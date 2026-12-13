import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { getYouTubeReadAccessToken } from './auth/google.js';
import { guard, ok } from './errors.js';
import {
  getChannelInfo,
  getSubscriptionsFeed,
  getVideoComments,
  getVideoDetails,
  listSubscriptions,
  searchChannels,
  searchVideos,
} from './youtube/client.js';
import { fetchTranscript, searchTranscriptSegments } from './youtube/transcript.js';

const READ_ONLY = {
  readOnlyHint: true,
  idempotentHint: true,
  openWorldHint: true,
} as const;

const pagination = {
  limit: z.number().int().min(1).max(500).default(20),
  cursor: z.string().optional(),
};

/** Register every pass-1 tool once so the HTTP and stdio transports share it. */
export function registerYoutubeTools(server: McpServer): void {
  server.registerTool(
    'get_video_details',
    {
      title: 'Get video details',
      description: 'Fetch a YouTube video title, channel, publish date, duration, stats, description and parsed chapter timestamps.',
      inputSchema: { videoId: z.string().min(1).describe('YouTube video id, e.g. dQw4w9WgXcQ') },
      annotations: READ_ONLY,
    },
    async ({ videoId }) => guard(async () => ok(await getVideoDetails(videoId))),
  );

  server.registerTool(
    'get_transcript',
    {
      title: 'Get transcript',
      description: 'Fetch captions with start timestamps. Can be limited to a time range. Free source; Vercel IPs may be blocked, in which case use the local stdio MCP.',
      inputSchema: {
        videoId: z.string().min(1),
        languages: z.array(z.string()).default(['en']).describe('Language priority, e.g. ["en","hi"]'),
        start: z.number().min(0).optional().describe('Start time in seconds'),
        end: z.number().min(0).optional().describe('End time in seconds'),
        ...pagination,
      },
      annotations: READ_ONLY,
    },
    async ({ videoId, languages, start, end, limit }) =>
      guard(async () => {
        const transcript = await fetchTranscript(videoId, languages, { start, end, maxSegments: limit });
        return ok(transcript);
      }),
  );

  server.registerTool(
    'search_transcript',
    {
      title: 'Search transcript',
      description: 'Search a video transcript by keyword or phrase and return matching lines with timestamps and surrounding context.',
      inputSchema: {
        videoId: z.string().min(1),
        query: z.string().min(1),
        languages: z.array(z.string()).default(['en']),
        ...pagination,
      },
      annotations: READ_ONLY,
    },
    async ({ videoId, query, languages, limit }) =>
      guard(async () => {
        const transcript = await fetchTranscript(videoId, languages);
        return ok({
          videoId,
          query,
          matches: searchTranscriptSegments(transcript, query, limit),
        });
      }),
  );

  server.registerTool(
    'search_videos',
    {
      title: 'Search videos',
      description: 'Search YouTube videos by query, sort order, duration and upload window. Results are cached server-side.',
      inputSchema: {
        query: z.string().min(1),
        order: z.enum(['date', 'rating', 'viewCount', 'relevance', 'title']).default('relevance'),
        videoDuration: z.enum(['any', 'short', 'medium', 'long']).default('any'),
        publishedAfter: z.string().optional().describe('RFC3339 timestamp, e.g. 2026-01-01T00:00:00Z'),
        ...pagination,
      },
      annotations: READ_ONLY,
    },
    async ({ query, order, videoDuration, publishedAfter, limit, cursor }) =>
      guard(async () => ok(await searchVideos({ query, order, videoDuration, publishedAfter, limit, cursor }))),
  );

  server.registerTool(
    'get_channel_info',
    {
      title: 'Get channel info',
      description: 'Fetch channel metadata, subscriber/view counts and a few recent uploads.',
      inputSchema: {
        channelId: z.string().min(1).describe('Channel id, usually starts with UC'),
        recentUploads: z.number().int().min(0).max(50).default(5),
      },
      annotations: READ_ONLY,
    },
    async ({ channelId, recentUploads }) =>
      guard(async () => ok(await getChannelInfo(channelId, recentUploads))),
  );

  server.registerTool(
    'get_video_comments',
    {
      title: 'Get video comments',
      description: 'Fetch top-level comments by relevance or newest, or replies to a top-level comment. Capped for lean context.',
      inputSchema: {
        videoId: z.string().min(1),
        order: z.enum(['time', 'relevance']).default('relevance'),
        repliesOf: z.string().optional().describe('Top-level comment id to fetch replies for'),
        ...pagination,
      },
      annotations: READ_ONLY,
    },
    async ({ videoId, order, repliesOf, limit, cursor }) =>
      guard(async () => ok(await getVideoComments({ videoId, order, repliesOf, limit, cursor }))),
  );

  server.registerTool(
    'search_channels',
    {
      title: 'Search channels',
      description: 'Search YouTube channels by keyword. Use the returned channel id with subscribe tools in pass 2.',
      inputSchema: { query: z.string().min(1), ...pagination },
      annotations: READ_ONLY,
    },
    async ({ query, limit, cursor }) =>
      guard(async () => ok(await searchChannels({ query, limit, cursor }))),
  );

  server.registerTool(
    'list_subscriptions',
    {
      title: 'List subscriptions',
      description: "List the authorized user's YouTube channel subscriptions (requires Google OAuth, read-only scope).",
      inputSchema: pagination,
      annotations: READ_ONLY,
    },
    async ({ limit, cursor }) =>
      guard(async () => {
        const accessToken = await getYouTubeReadAccessToken();
        return ok(await listSubscriptions({ limit, cursor, accessToken }));
      }),
  );

  server.registerTool(
    'get_subscriptions_feed',
    {
      title: 'Get subscriptions feed',
      description: 'List recent uploads from the authorized user\'s subscribed channels, built from uploads playlists to stay within API quota.',
      inputSchema: {
        since: z.string().optional().describe('RFC3339 cutoff; defaults to 7 days ago'),
        maxChannels: z.number().int().min(1).max(100).default(50),
        limit: z.number().int().min(1).max(100).default(20),
      },
      annotations: READ_ONLY,
    },
    async ({ since, maxChannels, limit }) =>
      guard(async () => {
        const accessToken = await getYouTubeReadAccessToken();
        const cutoff = since ?? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        return ok(await getSubscriptionsFeed({ accessToken, since: cutoff, limit, maxChannels }));
      }),
  );
}
