import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { transcriptSettings } from '../config.js';
import { ToolError } from '../errors.js';
import { readTranscriptCache, writeTranscriptCache } from '../db/client.js';

const execFileAsync = promisify(execFile);

export interface TranscriptSegment {
  text: string;
  start: number;
  duration: number;
}

export interface Transcript {
  segments: TranscriptSegment[];
  language: string;
  generated: boolean;
}

interface PythonResult {
  segments?: TranscriptSegment[];
  language?: string;
  generated?: boolean;
  error?: string;
}

function isBlocked(message: string): boolean {
  return /(blocked|forbidden|429|403|rate.?limit|requestblocked|ipblocked|please try again|sign in to confirm)/i.test(message);
}

/**
 * Free transcript path. Uses jdepoix/youtube-transcript-api through the
 * bundled Python script. On Vercel the upstream usually blocks datacenter
 * IPs; callers receive a structured `upstream_blocked` error with a hint to
 * use the local stdio MCP instead.
 */
export async function fetchTranscript(
  videoId: string,
  languages: string[] = ['en'],
  options: { force?: boolean; start?: number; end?: number; maxSegments?: number } = {},
): Promise<Transcript> {
  const language = languages[0] ?? 'en';
  if (!options.force) {
    try {
      const cached = await readTranscriptCache(videoId, language);
      if (cached) return sliceTranscript(cached, options);
    } catch {
      // Cache is optional (unset DATABASE_URL on a local machine).
    }
  }

  const { python, script } = transcriptSettings();
  const scriptPath = path.isAbsolute(script)
    ? script
    : path.resolve(/* turbopackIgnore: true */ process.cwd(), script);

  let stdout: string;
  try {
    const result = await execFileAsync(python, [scriptPath, videoId, languages.join(',')], {
      cwd: process.cwd(),
      timeout: 90_000,
      maxBuffer: 10 * 1024 * 1024,
      env: process.env,
    });
    stdout = result.stdout;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    if (/enoent|not found/i.test(detail) && /python/i.test(detail)) {
      throw new ToolError(
        'upstream_error',
        'Python or youtube-transcript-api is not available.',
        'Install Python 3 and `pip install youtube-transcript-api`, then retry with the local stdio MCP.',
      );
    }
    throw new ToolError(
      isBlocked(detail) ? 'upstream_blocked' : 'upstream_error',
      'Transcript fetch failed before reaching a caption track.',
      isBlocked(detail)
        ? 'YouTube blocks this server IP. Run the local stdio MCP from your home network for full transcripts.'
        : 'Retry once; if it keeps failing, use the local stdio MCP.',
    );
  }

  let parsed: PythonResult;
  try {
    parsed = JSON.parse(stdout.trim()) as PythonResult;
  } catch {
    throw new ToolError(
      'upstream_error',
      'Transcript helper returned unreadable output.',
      'Check the Python script and youtube-transcript-api installation.',
    );
  }

  if (parsed.error || !parsed.segments || parsed.segments.length === 0) {
    const message = parsed.error ?? 'No captions are available for this video.';
    throw new ToolError(
      isBlocked(message) ? 'upstream_blocked' : 'not_found',
      message,
      isBlocked(message)
        ? 'YouTube blocks this server IP. Run the local stdio MCP from your home network for full transcripts.'
        : 'This video may have captions disabled. Try another video.',
    );
  }

  const transcript: Transcript = {
    segments: parsed.segments,
    language: parsed.language ?? language,
    generated: Boolean(parsed.generated),
  };

  try {
    await writeTranscriptCache(videoId, transcript);
  } catch {
    // best effort
  }

  return sliceTranscript(transcript, options);
}

export function sliceTranscript(
  transcript: Transcript,
  options: { start?: number; end?: number; maxSegments?: number } = {},
): Transcript {
  let segments = transcript.segments;
  if (options.start !== undefined) segments = segments.filter((s) => s.start >= options.start!);
  if (options.end !== undefined) segments = segments.filter((s) => s.start <= options.end!);
  const max = options.maxSegments ?? 500;
  return { ...transcript, segments: segments.slice(0, max) };
}

export interface TranscriptMatch {
  start: number;
  text: string;
  context: string;
}

/** Keyword/phrase search over transcript segments with neighbouring context. */
export function searchTranscriptSegments(
  transcript: Transcript,
  query: string,
  limit: number,
): TranscriptMatch[] {
  const needle = query.toLowerCase();
  const matches: TranscriptMatch[] = [];
  const segments = transcript.segments;
  for (let index = 0; index < segments.length && matches.length < limit; index += 1) {
    const segment = segments[index];
    if (!segment.text.toLowerCase().includes(needle)) continue;
    const before = segments[index - 1]?.text ?? '';
    const after = segments[index + 1]?.text ?? '';
    matches.push({
      start: segment.start,
      text: segment.text,
      context: [before, segment.text, after].filter(Boolean).join(' '),
    });
  }
  return matches;
}
