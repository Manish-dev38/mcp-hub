import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  GOOGLE_TOKEN_ENDPOINT,
  requireEnv,
  YOUTUBE_READ_SCOPE,
} from '../config.js';
import { ToolError } from '../errors.js';
import { sql } from '../db/client.js';

interface EncryptedToken {
  ciphertext: string;
  iv: string;
  tag: string;
}

function encryptionKey(): Buffer {
  const key = Buffer.from(requireEnv('GOOGLE_TOKEN_ENCRYPTION_KEY'), 'base64');
  if (key.length !== 32) {
    throw new Error('GOOGLE_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
  }
  return key;
}

export function encryptToken(plaintext: string): EncryptedToken {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  };
}

export function decryptToken(value: EncryptedToken): string {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(value.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

export async function saveGoogleRefreshToken(userId: string, refreshToken: string): Promise<void> {
  const encrypted = encryptToken(refreshToken);
  await sql()`INSERT INTO google_tokens (user_id, refresh_ciphertext, refresh_iv, refresh_tag) VALUES (${userId}, ${encrypted.ciphertext}, ${encrypted.iv}, ${encrypted.tag}) ON CONFLICT (user_id) DO UPDATE SET refresh_ciphertext = EXCLUDED.refresh_ciphertext, refresh_iv = EXCLUDED.refresh_iv, refresh_tag = EXCLUDED.refresh_tag, updated_at = now()`;
}

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

/**
 * Read the owner's encrypted refresh token, exchange it for a short-lived
 * access token, and persist a rotated refresh token if Google returns one.
 */
export async function getGoogleAccessToken(userId = 'owner'): Promise<string> {
  const rows = (await sql()`SELECT refresh_ciphertext, refresh_iv, refresh_tag FROM google_tokens WHERE user_id = ${userId}`) as unknown as Array<{
    refresh_ciphertext: string;
    refresh_iv: string;
    refresh_tag: string;
  }>;
  const row = rows[0];

  if (!row) {
    throw new ToolError(
      'auth_required',
      'No Google authorization has been stored for this user.',
      'Run the Google OAuth consent flow once, then call saveGoogleRefreshToken.',
    );
  }

  const refreshToken = decryptToken({
    ciphertext: row.refresh_ciphertext,
    iv: row.refresh_iv,
    tag: row.refresh_tag,
  });

  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: requireEnv('GOOGLE_CLIENT_ID'),
      client_secret: requireEnv('GOOGLE_CLIENT_SECRET'),
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  const body = (await response.json()) as GoogleTokenResponse;
  if (!response.ok || !body.access_token) {
    throw new ToolError(
      'auth_required',
      'Google token refresh failed.',
      `Check GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET and the stored refresh token. Upstream said: ${body.error_description ?? body.error ?? response.status}`,
    );
  }

  if (body.refresh_token && body.refresh_token !== refreshToken) {
    await saveGoogleRefreshToken(userId, body.refresh_token);
  }

  return body.access_token;
}

/** Convenience for tools that only need read access. */
export async function getYouTubeReadAccessToken(userId = 'owner'): Promise<string> {
  // Pass 1 stores a token granted with youtube.readonly. Pass 2 will request
  // the `youtube` scope for write tools and can reuse the same storage.
  void YOUTUBE_READ_SCOPE;
  return getGoogleAccessToken(userId);
}
