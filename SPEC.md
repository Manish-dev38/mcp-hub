# Spec: Personal YouTube MCP Server on Vercel

## Problem Statement

Manish wants a personal YouTube MCP server that can fetch video details, captions/transcripts, channel information, comments, and channel subscriptions, and that is reachable from three clients: a chat UI on his own website, ChatGPT, and OpenCode. There is no official YouTube MCP server, and the obvious free transcript route (`youtube-transcript-api`, `yt-dlp`) is blocked from datacenter IPs such as Vercel's. He also intends to build equivalent MCP servers for Facebook, Instagram, and X later, so the first build must not paint him into a single-platform corner. The workspace is empty, so everything is built from scratch, and he does not currently have an apex domain or an existing website project to extend.

## Solution

Build one new Next.js application in TypeScript that serves (a) a stateless Streamable HTTP MCP endpoint at `/mcp` and (b) a minimal streaming chat UI. Ship 9 read-only tools in pass 1 and defer 11 write/OAuth tools to pass 2. Gate MCP access with OAuth 2.1 via WorkOS AuthKit so ChatGPT and OpenCode can connect with real CIMD/OAuth discovery. Use a separate Google OAuth client solely for YouTube Data API access, with the refresh token encrypted at rest in Neon Postgres. Fetch transcripts through a free `youtube-transcript-api` adapter with a local stdio entry point for reliable home-IP use; on Vercel, return a clear structured error when the upstream blocks the request. Organize the code as a pnpm/Turborepo monorepo so future platform MCP servers can share a core package while deploying independently.

## User Stories

1. As the owner, I want a single MCP endpoint at `/mcp` using the current stateless Streamable HTTP transport, so that modern MCP clients can connect without session state.
2. As the owner, I want the MCP server to reject unauthenticated requests with a 401 carrying RFC 9728 Protected Resource Metadata, so that only I can use it.
3. As the owner, I want WorkOS AuthKit to issue OAuth 2.1 tokens with PKCE S256, so that ChatGPT's connector can complete its OAuth flow.
4. As the owner, I want CIMD client metadata supported for both ChatGPT and OpenCode, so that neither client needs a manually registered client secret.
5. As the owner, I want the server to validate issuer, audience/resource indicator, expiry, and scopes on every token, so that a token minted for another resource cannot access my MCP.
6. As the owner, I want my website login to use the same WorkOS identity, so that I have one account across the website and the MCP clients.
7. As the owner, I want a Google Cloud OAuth client separate from the WorkOS client, so that YouTube API credentials never leak into MCP access tokens.
8. As the owner, I want the Google refresh token encrypted at rest in Neon with the key in an environment variable, so that a database read cannot expose it.
9. As the owner, I want the Google token refreshed automatically, so that I do not have to re-authorize after every expiry.
10. As the owner, I want the Google OAuth client configured in Personal mode for my single account, so that I can use `youtube.readonly` without a public verification review or 7-day test-user token expiry.
11. As a ChatGPT user, I want to add the server as a custom MCP connector with OAuth, so that I can ask ChatGPT to look up my YouTube data.
12. As an OpenCode user, I want to add the server as a remote MCP with OAuth auto-discovery, so that I can use the same tools in my terminal.
13. As a website user, I want a minimal chat page where I can type requests, so that I can drive the tools without leaving my browser.
14. As a website user, I want responses streamed token by token, so that the UI feels responsive.
15. As a website user, I want my conversation history kept in the browser, so that I can follow a multi-turn research session.
16. As a website user, I want an unauthorized session to be redirected to WorkOS login, so that the chat is private.
17. As the owner, I want the chat route to create an MCP client on the server side, so that no bearer token is exposed to the browser.
18. As the owner, I want to choose a default model from the available OpenAI-compatible models after a tool-calling capability check, so that MCP tool invocation actually works.
19. As the owner, I want the OpenAI-compatible API key referenced only through an environment variable, so that it is not committed to source control.
20. As the owner, I want to rotate the key that was pasted into the chat transcript, so that an exposed credential cannot be reused.
21. As an MCP client, I want `get_video_details` to return title, channel, publish date, duration, statistics, description, and parsed chapter timestamps, so that I can understand a video without opening YouTube.
22. As an MCP client, I want `get_transcript` to return captions with start timestamps, optionally limited to a time range, so that I can quote a specific moment.
23. As an MCP client, I want `search_transcript` to return matching lines with timestamps and surrounding context, so that I can find a phrase quickly.
24. As an MCP client, I want `search_videos` to filter by query, sort order, duration, and upload window, so that I can narrow large result sets.
25. As an MCP client, I want `get_channel_info` to return channel metadata, subscriber/view counts, and recent uploads, so that I can assess a channel.
26. As an MCP client, I want `get_video_comments` to return top-level comments or replies by relevance or newest, so that I can sample discussion without flooding context.
27. As an MCP client, I want `search_channels` to find channels by keyword, so that I can decide which channels to follow.
28. As an MCP client, I want `list_subscriptions` to show the channels I am subscribed to, so that I can review my feed.
29. As an MCP client, I want `get_subscriptions_feed` to list new uploads from my subscribed channels, so that I can see what changed since my last check.
30. As the owner, I want the subscriptions feed built from uploads playlists rather than `search.list`, so that it stays within the daily API quota.
31. As an MCP client, I want long results paginated with `cursor` and `limit`, so that responses fit the model's context window and Vercel's response cap.
32. As an MCP client, I want time-ranged transcript queries, so that I can avoid pulling an entire long video.
33. As an MCP client, I want tool failures returned as structured errors with a human-readable reason and a retry hint, so that I can tell a quota error from a blocked transcript.
34. As an MCP client, I want upstream 403/429 details hidden, so that raw provider errors do not leak into model context.
35. As the owner, I want manual captions preferred over auto-generated captions, so that transcript quality is higher when both exist.
36. As the owner, I want auto-generated captions as a fallback, so that videos without manual subtitles still produce a transcript.
37. As the owner, I want language preference `en` with fallback to any available language, so that English transcripts are chosen when possible.
38. As the owner, I want fetched transcripts cached for 24 hours in Neon, so that repeat queries do not hit YouTube again.
39. As the owner, I want search results cached server-side, so that the separate 100-call/day `search.list` bucket is not wasted on repeated queries.
40. As the owner, I want transcript failures on Vercel to return a structured hint to run the local stdio MCP, so that I know how to get a full transcript when datacenter IPs are blocked.
41. As the owner, I want a local stdio entry point for the same tool implementations, so that I can use them from my home IP through MCP Inspector or OpenCode.
42. As the owner, I want no paid transcript API and no residential proxy, so that the tool stays free.
43. As the owner, I want a new Vercel project under my existing team using a `*.vercel.app` domain, so that I can deploy without buying a domain.
44. As the owner, I want a new `mcp_hub` database in my existing Neon project, so that MCP data is isolated from my existing application databases.
45. As the owner, I want a pnpm/Turborepo monorepo with a shared core package and separate app packages, so that Facebook, Instagram, and X servers can reuse the same foundations.
46. As the owner, I want the first deployment to contain both the MCP endpoint and the chat UI, so that I have a working end-to-end system before splitting platforms apart.
47. As the owner, I want a clear split point where the chat UI becomes a hub app and each platform gets its own MCP deployment, so that adding platform two does not require a rewrite.
48. As the owner, I want future social-platform integrations to use official APIs only, so that I avoid terms-of-service violations and account bans.
49. As the owner, I want pass 2 to add subscribe/unsubscribe plus playlist, comment, metadata, and upload tools behind the `youtube` write scope, so that write capabilities are isolated from the read-only first release.
50. As the owner, I want `list_playlists` and `get_playlist_items` treated as OAuth read tools in pass 2, so that private playlist data is only accessible after explicit authorization.
51. As the owner, I want a setup checklist for WorkOS and Google Cloud steps I must perform manually, so that I can complete provisioning without guessing.
52. As the owner, I want to verify the deployed endpoint with MCP Inspector and both real clients, so that I know the OAuth discovery and tool schemas work outside my machine.

## Implementation Decisions

- A single Next.js App Router TypeScript application hosts the MCP endpoint and the chat UI in pass 1.
- The MCP endpoint uses `mcp-handler` v2 with the stateless Streamable HTTP transport (spec 2026-07-28); the legacy SSE endpoints are not exposed.
- A shared core package holds YouTube client logic, tool definitions, caching, transcript adapters, error shaping, and database access. The web app and a local stdio server are thin consumers of that core.
- Tool interfaces: `get_video_details`, `get_transcript`, `search_transcript`, `search_videos`, `get_channel_info`, `get_video_comments`, `search_channels`, `list_subscriptions`, `get_subscriptions_feed`. Each accepts a `limit` and, where applicable, a `cursor`; transcript tools additionally accept a time range. Tools return structured content plus pagination metadata, or structured errors with a retry hint.
- The subscriptions feed is composed from `subscriptions.list`, channel uploads playlists, and `playlistItems.list` filtered by `publishedAfter`; it does not use `search.list`.
- Search caching and transcript caching are persisted in the `mcp_hub` Neon database with a 24-hour transcript TTL.
- YouTube metadata comes from Data API v3 using an API key for public reads and a user OAuth token for subscription reads. The user's Google refresh token is encrypted with AES-GCM at rest; the encryption key is an environment variable.
- MCP authorization is enforced with `withMcpAuth` token verification plus protected-resource metadata and CORS metadata endpoints. WorkOS AuthKit is the authorization server. DCR and CIMD registration are the IdP's responsibility, not the MCP server's.
- Pass 1 requests only the `youtube.readonly` Google scope. The `youtube` write scope and the 11 write tools belong to pass 2.
- The chat route creates a server-side MCP client using the AI SDK's MCP client factory, connects it to the MCP endpoint with the user's token, passes the tools to `streamText`, and streams the result to the browser. Conversation history is browser-side only.
- The model provider is an OpenAI-compatible endpoint. The default model is selected after a function/tool-calling capability check; the key is supplied only via `OPENAI_COMPAT_API_KEY`.
- The transcript adapter prefers the free `youtube-transcript-api` library, manual captions before auto-generated captions, `en` before other languages, and returns a structured blocked/upstream error on Vercel. A local stdio consumer of the same adapter provides reliable transcripts from a residential IP.
- Deployment target is a new Vercel project on team `manish's projects` using a `*.vercel.app` domain. The Neon database is created inside the existing `flat-fire-34327533` project.
- Pass 2 will add subscribe/unsubscribe, list/get/create/update playlist items, comment posting and replies, metadata updates, and video upload; the chat becomes a hub app and each platform gets its own MCP deployment.
- Passwords, secrets, and connection strings are never committed; only environment-variable references appear in code and documentation.

## Testing Decisions

- A good test asserts externally observable behavior only: tool names, input schemas, returned content, pagination behavior, and error shape. It must not assert internal function calls or database queries.
- Primary seam: the MCP tool interface itself. Drive the same core tools through the local stdio server with an MCP client (MCP Inspector) so that all 9 pass-1 tools can be exercised without Vercel auth or network dependency.
- Secondary seam: the deployed `/mcp` endpoint, tested once end-to-end with an MCP client using the real OAuth flow to prove PRM discovery, CIMD, and resource-indicator validation work.
- Chat seam: the chat page driven in a browser to confirm a user prompt results in streamed output and at least one MCP tool invocation.
- Transcript adapter seam: test with recorded transcript fixtures and an injected fetch/child-process boundary, because YouTube responses and IP blocking are not deterministic. These tests assert caption preference, language fallback, time-range slicing, and the structured blocked error.
- Data API client seam: tests inject a fake `fetch` to assert request construction and pagination without consuming the real daily quota.
- There is no prior art in this repository; tests are new. Prefer public tool surfaces over new internal seams, and add at most one seam per external dependency (YouTube API, transcript source, database).

## Out of Scope

- The 11 write/OAuth tools (`subscribe_to_channel`, `unsubscribe_from_channel`, `list_playlists`, `get_playlist_items`, `create_playlist`, `add_to_playlist`, `remove_from_playlist`, `post_comment`, `reply_to_comment`, `update_video_metadata`, `upload_video`) are pass 2.
- Facebook, Instagram, and X MCP servers are out of scope beyond the shared monorepo seam.
- No paid transcript API, no residential/mobile proxy, and no scraping of social platforms.
- No custom apex domain, no multi-user support, and no public OAuth verification for sensitive scopes (Google Personal mode, single owner account only).
- No saved conversations in the database, no model picker, and no tool-call transparency panel in pass 1.
- No observability stack, rate limiting beyond platform defaults, or WAF configuration in pass 1.

## Further Notes

- There is no official YouTube MCP server; this spec defines its own tool set from the owner's checklist.
- The free transcript path is expected to fail from Vercel (datacenter IP blocking). This is accepted: the hosted server returns a clear error, and the local stdio server is the reliable path for full transcripts.
- YouTube Data API quota: 10,000 units/day for most endpoints, plus a separate 100-call/day bucket for `search.list` and 100-call/day for `videos.insert` (since 2026-06-01). Caching and uploads-playlist-based feeds keep us within both budgets.
- Vercel function default timeout is 300s and response bodies are capped at 4.5 MB; pagination and time ranges keep tools within those limits.
- Vercel KV and Vercel Postgres are deprecated; Neon and Upstash are the supported storage options, and Neon was chosen for the durable encrypted token row.
- Google Identity cannot act as the MCP authorization server because it lacks DCR/CIMD; WorkOS was selected for that role.
- The OpenAI-compatible API key was pasted into the conversation and must be rotated before deployment.
- The WorkOS account and Google Cloud project are manual prerequisites; no code can complete those steps.
