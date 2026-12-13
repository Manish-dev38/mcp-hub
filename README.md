# mcp-hub

Personal, auth-gated YouTube MCP server on Vercel, with a chat UI, ChatGPT and OpenCode support, and a shared monorepo for future Facebook/Instagram/X MCPs.

See [SPEC.md](SPEC.md) and [issue #1](https://github.com/Manish-dev38/mcp-hub/issues/1) for the full design.

## Layout

- `packages/core` — shared MCP tools, YouTube client, transcript adapter, Neon storage, error shaping.
- `apps/youtube-mcp` — Next.js app: `/api/mcp`, `/api/chat`, chat page, WorkOS login, and a local stdio entry point.

## Pass-1 tools (9, read-only)

`get_video_details`, `get_transcript`, `search_transcript`, `search_videos`, `get_channel_info`, `get_video_comments`, `search_channels`, `list_subscriptions`, `get_subscriptions_feed`.

Write tools (subscribe/unsubscribe, playlists, comments, metadata, upload) are pass 2.

## Prerequisites

- Node 22+ and pnpm (`corepack pnpm` works without a global install).
- Python 3 with `pip install youtube-transcript-api` for **local** transcripts only.
- Neon Postgres database `mcp_hub` in project `flat-fire-34327533` (Sydney).
- WorkOS AuthKit project, Google Cloud project with YouTube Data API v3, and an OpenAI-compatible API key.

## Guided setup (recommended)

`scripts/setup-wizard.sh` walks you through every manual dashboard step (WorkOS, Google, Neon), opens each page, captures values, and writes them to `.env.local`. Run it from the repo root:

```sh
"C:\Program Files\Git\bin\bash.exe" scripts/setup-wizard.sh
```

It asks for secrets with hidden input and is safe to re-run — existing values are offered as defaults. Google is configured in **Personal mode** (single account, no 7-day refresh-token expiry). The refresh token is fed directly to `token:set` and is never written to `.env.local`.

## Manual setup

1. Install and build:

   ```sh
   corepack pnpm install
   corepack pnpm build
   ```

2. Copy `.env.example` to `.env.local` and fill it in. Vercel uses the same names as project environment variables.
3. Create the Neon schema by running `packages/core/src/db/schema.sql` against the `mcp_hub` database.
4. Run the model capability check before choosing a chat model. It rotates-in your **new** key (never the one pasted into chat):

   ```sh
   corepack pnpm --filter @mcp-hub/youtube-mcp model:check
   ```

5. Store your Google refresh token once (read-only `youtube.readonly` scope):

   ```sh
   GOOGLE_REFRESH_TOKEN=... corepack pnpm --filter @mcp-hub/youtube-mcp token:set owner
   ```

6. WorkOS dashboard:
   - Set `NEXT_PUBLIC_WORKOS_REDIRECT_URI` to `https://<your-domain>/api/auth/callback` and register that callback.
   - Register `/sign-in` as the Initiate login URI.
   - Enable **CIMD** in Connect → Configuration (leave DCR on for older clients).
   - Add `MCP_URL` (e.g. `https://<project>.vercel.app/api/mcp`) as a **Resource Indicator / MCP resource**. It must match the JWT `aud` and the protected-resource metadata.
   - Set `AUTHKIT_DOMAIN` to your AuthKit issuer (`https://<subdomain>.authkit.app`).
7. Google Cloud: enable YouTube Data API v3, put the OAuth consent screen in **Testing** mode with your own email as test user, create a web OAuth client, and grant `youtube.readonly`.

## Run and verify locally

```sh
corepack pnpm dev
```

- Chat UI: `http://localhost:3000` (sign in with WorkOS).
- MCP endpoint: `http://localhost:3000/api/mcp` (requires a bearer token).
- Protected resource metadata: `/.well-known/oauth-protected-resource`.

Local stdio MCP (full transcripts from your home IP):

```sh
corepack pnpm --filter @mcp-hub/youtube-mcp mcp:stdio
```

Verify all nine tools with MCP Inspector pointed at that stdio command, then verify the deployed `/mcp` endpoint with ChatGPT or OpenCode.

OpenCode remote config example:

```json
{
  "mcp": {
    "servers": {
      "youtube": {
        "type": "remote",
        "url": "https://<project>.vercel.app/api/mcp",
        "oauth": true
      }
    }
  }
}
```

## Deploy to Vercel

Create a new project from `Manish-dev38/mcp-hub` on team `manish's projects` with:

- Root Directory: `apps/youtube-mcp`
- Install Command: `cd ../.. && corepack pnpm install`
- Build Command: `cd ../.. && corepack pnpm turbo run build --filter=@mcp-hub/youtube-mcp`
- Output Directory: `.next`
- All `.env.example` values as environment variables.

A `*.vercel.app` domain is enough; no apex domain is configured.

## Known limitations

- Free transcripts come from `youtube-transcript-api`; Vercel/datacenter IPs are usually blocked. The hosted tool returns a structured error pointing to the local stdio MCP.
- `search.list` has a separate 100-call/day bucket; results are cached for 24 hours.
- The website chat uses the WorkOS session token, so token verification accepts both the MCP resource audience and the WorkOS client-id audience from the same tenant.
- The API key pasted into chat must be rotated; only the environment variable is referenced in code.
