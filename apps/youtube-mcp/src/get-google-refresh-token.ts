/**
 * One-time OAuth helper: mint a Google refresh token for the owner account and
 * store it encrypted in Neon. Run from the repo root:
 *
 *   corepack pnpm --filter @mcp-hub/youtube-mcp google:auth
 *
 * Requires GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, DATABASE_URL and
 * GOOGLE_TOKEN_ENCRYPTION_KEY in .env.local, and
 * http://localhost:3000/api/auth/callback registered on the OAuth client.
 */
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

export {};

const envPath = path.resolve(process.cwd(), '../../.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

async function main() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = 'http://localhost:3000/api/auth/callback';
  if (!clientId || !clientSecret) throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set');

  const state = createHash('sha256').update(randomBytes(32)).digest('hex');
  const authorizeUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authorizeUrl.searchParams.set('client_id', clientId);
  authorizeUrl.searchParams.set('redirect_uri', redirectUri);
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/youtube.readonly');
  authorizeUrl.searchParams.set('access_type', 'offline');
  authorizeUrl.searchParams.set('prompt', 'consent');
  authorizeUrl.searchParams.set('state', state);

  const { saveGoogleRefreshToken } = await import('@mcp-hub/core');

  let finished = false;
  const timeout = setTimeout(() => {
    if (finished) return;
    console.error('Timed out waiting for Google consent. Re-run the command and approve sooner.');
    server.close();
    process.exit(1);
  }, 5 * 60 * 1000);

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost:3000');
    if (url.pathname !== '/api/auth/callback') {
      response.writeHead(404).end('Not found');
      return;
    }

    const code = url.searchParams.get('code');
    const returnedState = url.searchParams.get('state');
    if (!code || returnedState !== state) {
      response.writeHead(400, { 'content-type': 'text/plain' }).end('Invalid OAuth response');
      return;
    }

    response.writeHead(200, { 'content-type': 'text/html' }).end(
      '<h1>Authorization complete</h1><p>You can close this tab.</p>',
    );
    console.log('Callback received; exchanging code for tokens…');

    try {
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      const tokens = (await tokenResponse.json()) as {
        refresh_token?: string;
        error?: string;
        error_description?: string;
      };
      console.log('Token endpoint responded:', tokenResponse.status);
      if (!tokenResponse.ok || !tokens.refresh_token) {
        throw new Error(tokens.error_description ?? tokens.error ?? `token endpoint returned ${tokenResponse.status}`);
      }

      console.log('Storing encrypted token in Neon…');
      await saveGoogleRefreshToken('owner', tokens.refresh_token);
      finished = true;
      clearTimeout(timeout);
      server.close();
      console.log('Stored an encrypted Google refresh token for owner in Neon.');
      process.exit(0);
    } catch (error) {
      finished = true;
      clearTimeout(timeout);
      server.close();
      console.error('Failed to store the token:', error instanceof Error ? error.message : String(error));
      process.exit(1);
    }
  });

  server.listen(3000, '127.0.0.1', () => {
    const url = authorizeUrl.toString();
    console.log('Open this URL in your browser and approve access:');
    console.log(url);
    try {
      spawn('explorer.exe', [url], { detached: true, stdio: 'ignore' }).unref();
    } catch {
      console.log('Could not open a browser automatically; copy the URL above.');
    }
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
