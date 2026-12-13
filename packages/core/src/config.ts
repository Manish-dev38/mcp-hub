/** Centralized environment access. Nothing secret is ever hard-coded. */

export function requireEnv(name: string, env: NodeJS.ProcessEnv = process.env): string {
  const value = env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export function optionalEnv(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env[name] || undefined;
}

export const CACHE_TTL_HOURS = 24;

export const YOUTUBE_API_ROOT = 'https://www.googleapis.com/youtube/v3';
export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

/** Pass 1 never asks for write scopes. Pass 2 will add `youtube`. */
export const YOUTUBE_READ_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

export function transcriptSettings(env: NodeJS.ProcessEnv = process.env) {
  return {
    python: optionalEnv('TRANSCRIPT_PYTHON', env) ?? 'python',
    script: optionalEnv('TRANSCRIPT_SCRIPT', env) ?? 'packages/core/scripts/transcript.py',
  };
}
