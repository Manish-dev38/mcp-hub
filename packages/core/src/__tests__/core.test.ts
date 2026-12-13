import { describe, expect, it } from 'vitest';
import { fail, ok, ToolError } from '../errors.js';
import { parseChapters } from '../youtube/client.js';
import { searchTranscriptSegments, sliceTranscript, type Transcript } from '../youtube/transcript.js';

const transcript: Transcript = {
  language: 'en',
  generated: false,
  segments: [
    { text: 'Welcome to the video', start: 0, duration: 3 },
    { text: 'Today we cover MCP servers', start: 3, duration: 4 },
    { text: 'Here is the keyword example', start: 7, duration: 4 },
    { text: 'Thanks for watching', start: 11, duration: 3 },
  ],
};

describe('parseChapters', () => {
  it('parses valid chapters from a description', () => {
    const chapters = parseChapters('Intro\n0:00 Start\n1:30 Middle\n3:00 End');
    expect(chapters).toEqual([
      { start: 0, title: 'Start' },
      { start: 90, title: 'Middle' },
      { start: 180, title: 'End' },
    ]);
  });

  it('returns no chapters when YouTube rules are not met', () => {
    expect(parseChapters('0:00 Start\n0:02 Too short')).toEqual([]);
    expect(parseChapters('No timestamps here')).toEqual([]);
  });
});

describe('transcript tools', () => {
  it('slices a transcript by time range and caps the number of segments', () => {
    expect(sliceTranscript(transcript, { start: 3, end: 8 }).segments.map((s) => s.text)).toEqual([
      'Today we cover MCP servers',
      'Here is the keyword example',
    ]);
    expect(sliceTranscript(transcript, { maxSegments: 2 }).segments).toHaveLength(2);
  });

  it('returns matching lines with neighbouring context', () => {
    const matches = searchTranscriptSegments(transcript, 'keyword', 10);
    expect(matches).toHaveLength(1);
    expect(matches[0].start).toBe(7);
    expect(matches[0].context).toContain('Today we cover MCP servers');
    expect(matches[0].context).toContain('Thanks for watching');
  });
});

describe('structured results', () => {
  it('returns successful content with structured data', () => {
    const result = ok({ value: 1 });
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toEqual({ value: 1 });
  });

  it('turns a ToolError into a retryable structured error', () => {
    const result = fail(new ToolError('upstream_blocked', 'blocked', 'use local stdio'));
    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text)).toEqual({
      error: 'blocked',
      hint: 'use local stdio',
      kind: 'upstream_blocked',
    });
  });
});
