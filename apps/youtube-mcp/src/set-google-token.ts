import { saveGoogleRefreshToken } from '@mcp-hub/core';
import { requireEnv } from '@mcp-hub/core';

/**
 * One-time setup: encrypt and store the owner's Google refresh token.
 * Set GOOGLE_REFRESH_TOKEN in the environment (do not pass it on the command
 * line), then run:  pnpm --filter @mcp-hub/youtube-mcp token:set [userId]
 */
const userId = process.argv[2] ?? 'owner';

const refreshToken = requireEnv('GOOGLE_REFRESH_TOKEN');
await saveGoogleRefreshToken(userId, refreshToken);
console.log(`Stored an encrypted Google refresh token for ${userId}.`);
