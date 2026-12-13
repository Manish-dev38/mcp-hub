import { neon } from '@neondatabase/serverless';
import { requireEnv } from '../config.js';

type Sql = ReturnType<typeof neon>;

let cachedSql: Sql | undefined;

export function sql(): Sql {
  if (!cachedSql) cachedSql = neon(requireEnv('DATABASE_URL'));
  return cachedSql;
}

const DAY = 24 * 60 * 60 * 1000;

export async function readSearchCache<T>(cacheKey: string): Promise<T | undefined> {
  const rows = (await sql()`SELECT payload FROM search_cache WHERE cache_key = ${cacheKey} AND fetched_at > now() - interval '24 hours'`) as Array<{ payload: T }>;
  return rows[0]?.payload ?? undefined;
}

export async function writeSearchCache(cacheKey: string, payload: unknown): Promise<void> {
  await sql()`INSERT INTO search_cache (cache_key, payload) VALUES (${cacheKey}, ${JSON.stringify(payload)}::jsonb) ON CONFLICT (cache_key) DO UPDATE SET payload = EXCLUDED.payload, fetched_at = now()`;
}

export async function readTranscriptCache(
  videoId: string,
  language: string,
): Promise<
  | { segments: Array<{ text: string; start: number; duration: number }>; language: string; generated: boolean }
  | undefined
> {
  const rows = (await sql()`SELECT segments, language, generated FROM transcript_cache WHERE video_id = ${videoId} AND language = ${language} AND fetched_at > now() - interval '24 hours'`) as Array<{ segments: unknown; language: string; generated: boolean }>;
  const row = rows[0];
  if (!row) return undefined;
  return {
    segments: row.segments as unknown as Array<{ text: string; start: number; duration: number }>,
    language: String(row.language),
    generated: Boolean(row.generated),
  };
}

export async function writeTranscriptCache(
  videoId: string,
  value: { segments: Array<{ text: string; start: number; duration: number }>; language: string; generated: boolean },
): Promise<void> {
  await sql()`INSERT INTO transcript_cache (video_id, language, generated, segments) VALUES (${videoId}, ${value.language}, ${value.generated}, ${JSON.stringify(value.segments)}::jsonb) ON CONFLICT (video_id, language) DO UPDATE SET generated = EXCLUDED.generated, segments = EXCLUDED.segments, fetched_at = now()`;
}
