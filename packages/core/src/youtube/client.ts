import { requireEnv, YOUTUBE_API_ROOT } from '../config.js';
import { ToolError } from '../errors.js';
import { readSearchCache, writeSearchCache } from '../db/client.js';

export interface Page<T> {
  items: T[];
  nextCursor?: string;
  totalResults?: number;
}

export interface Chapter {
  start: number;
  title: string;
}

export interface VideoDetails {
  id: string;
  title: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  description: string;
  durationSeconds: number;
  viewCount?: string;
  likeCount?: string;
  commentCount?: string;
  chapters: Chapter[];
  thumbnails?: Record<string, { url: string; width?: number; height?: number }>;
}

export interface VideoSummary {
  videoId: string;
  title: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  description: string;
}

export interface ChannelInfo {
  id: string;
  title: string;
  description: string;
  customUrl?: string;
  publishedAt: string;
  subscriberCount?: string;
  viewCount?: string;
  videoCount?: string;
  uploadsPlaylistId?: string;
  recentUploads: VideoSummary[];
}

export interface CommentSummary {
  id: string;
  author: string;
  text: string;
  likeCount?: string;
  publishedAt: string;
  replyCount?: number;
}

export interface SubscriptionSummary {
  id: string;
  channelId: string;
  title: string;
  description: string;
  newItemCount: number;
  totalItemCount?: number;
}

interface ApiError {
  error?: {
    code?: number;
    message?: string;
    reason?: string;
    errors?: Array<{ reason?: string; message?: string }>;
  };
}

function secondsFromIsoDuration(duration: string): number {
  const match = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(duration);
  if (!match) return 0;
  const [, days, hours, minutes, secs] = match;
  return (
    Number(days ?? 0) * 86400 +
    Number(hours ?? 0) * 3600 +
    Number(minutes ?? 0) * 60 +
    Number(secs ?? 0)
  );
}

/** YouTube chapters are parsed from the description, not exposed as a field. */
export function parseChapters(description: string): Chapter[] {
  const pattern = /^\s*((?:\d{1,2}:)?\d{1,2}:\d{2})\s*(.+?)\s*$/gm;
  const chapters: Chapter[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(description))) {
    const parts = match[1].split(':').map(Number);
    const start = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
    chapters.push({ start, title: match[2] });
  }
  const valid =
    chapters.length >= 3 &&
    chapters[0].start === 0 &&
    chapters.every((chapter, index) => index === 0 || chapter.start > chapters[index - 1].start) &&
    chapters.slice(1).every((chapter, index) => chapter.start - chapters[index].start >= 10);
  return valid ? chapters : [];
}

async function request<T>(
  resource: string,
  params: Record<string, string | number | boolean | undefined>,
  accessToken?: string,
): Promise<T> {
  const url = new URL(`${YOUTUBE_API_ROOT}/${resource}`);
  url.searchParams.set('key', requireEnv('YOUTUBE_API_KEY'));
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  }

  const response = await fetch(url, {
    headers: accessToken ? { authorization: `Bearer ${accessToken}` } : undefined,
  });
  const body = (await response.json().catch(() => ({}))) as T & ApiError;

  if (!response.ok) {
    const reason = body.error?.errors?.[0]?.reason ?? body.error?.reason ?? '';
    const message = body.error?.message ?? `YouTube API returned ${response.status}`;
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
      throw new ToolError(
        'quota_exceeded',
        'YouTube API quota is exhausted.',
        'Cached results are still available; retry after the quota resets at midnight Pacific Time.',
      );
    }
    if (response.status === 403 || reason === 'forbidden') {
      throw new ToolError(
        'auth_required',
        `YouTube API access denied: ${message}`,
        'Check the API key restrictions and, for private data, the Google OAuth consent.',
      );
    }
    if (response.status === 404 || reason === 'videoNotFound' || reason === 'channelNotFound') {
      throw new ToolError('not_found', message, 'Verify the id and that the video or channel is public.');
    }
    throw new ToolError('upstream_error', message, 'Retry once; if it persists, check the YouTube API status.');
  }
  return body;
}

interface VideoListResponse {
  items?: Array<{
    id: string;
    snippet?: {
      publishedAt?: string;
      channelId?: string;
      title?: string;
      description?: string;
      channelTitle?: string;
      thumbnails?: VideoDetails['thumbnails'];
    };
    contentDetails?: { duration?: string };
    statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  }>;
  nextPageToken?: string;
  pageInfo?: { totalResults?: number };
}

interface SearchResponse {
  items?: Array<{
    id?: { videoId?: string; channelId?: string };
    snippet?: {
      publishedAt?: string;
      channelId?: string;
      title?: string;
      description?: string;
      channelTitle?: string;
    };
  }>;
  nextPageToken?: string;
  pageInfo?: { totalResults?: number };
}

interface ChannelListResponse {
  items?: Array<{
    id: string;
    snippet?: { title?: string; description?: string; customUrl?: string; publishedAt?: string };
    statistics?: { subscriberCount?: string; viewCount?: string; videoCount?: string };
    contentDetails?: { relatedPlaylists?: { uploads?: string } };
  }>;
}

interface CommentThreadsResponse {
  items?: Array<{
    id: string;
    snippet?: {
      totalReplyCount?: number;
      topLevelComment?: {
        id?: string;
        snippet?: {
          authorDisplayName?: string;
          textOriginal?: string;
          likeCount?: string;
          publishedAt?: string;
        };
      };
    };
  }>;
  nextPageToken?: string;
}

interface CommentsResponse {
  items?: Array<{
    id: string;
    snippet?: {
      authorDisplayName?: string;
      textOriginal?: string;
      likeCount?: string;
      publishedAt?: string;
    };
  }>;
  nextPageToken?: string;
}

interface SubscriptionsResponse {
  items?: Array<{
    id: string;
    snippet?: {
      title?: string;
      description?: string;
      resourceId?: { channelId?: string };
    };
    contentDetails?: { totalItemCount?: number; newItemCount?: number };
  }>;
  nextPageToken?: string;
}

interface PlaylistItemsResponse {
  items?: Array<{
    snippet?: {
      publishedAt?: string;
      title?: string;
      description?: string;
      channelId?: string;
      channelTitle?: string;
      resourceId?: { videoId?: string };
    };
  }>;
  nextPageToken?: string;
}

function toVideoSummary(item: NonNullable<SearchResponse['items']>[number]): VideoSummary | undefined {
  if (!item.id?.videoId || !item.snippet) return undefined;
  return {
    videoId: item.id.videoId,
    title: item.snippet.title ?? '',
    channelId: item.snippet.channelId ?? '',
    channelTitle: item.snippet.channelTitle ?? '',
    publishedAt: item.snippet.publishedAt ?? '',
    description: item.snippet.description ?? '',
  };
}

export async function getVideoDetails(videoId: string): Promise<VideoDetails> {
  const response = await request<VideoListResponse>('videos.list', {
    part: 'snippet,contentDetails,statistics',
    id: videoId,
    maxResults: 1,
  });
  const item = response.items?.[0];
  if (!item) throw new ToolError('not_found', `Video ${videoId} was not found.`, 'Check the video id and visibility.');
  const snippet = item.snippet ?? {};
  return {
    id: item.id,
    title: snippet.title ?? '',
    channelId: snippet.channelId ?? '',
    channelTitle: snippet.channelTitle ?? '',
    publishedAt: snippet.publishedAt ?? '',
    description: snippet.description ?? '',
    durationSeconds: secondsFromIsoDuration(item.contentDetails?.duration ?? ''),
    viewCount: item.statistics?.viewCount,
    likeCount: item.statistics?.likeCount,
    commentCount: item.statistics?.commentCount,
    chapters: parseChapters(snippet.description ?? ''),
    thumbnails: snippet.thumbnails,
  };
}

export async function searchVideos(options: {
  query: string;
  order?: 'date' | 'rating' | 'viewCount' | 'relevance' | 'title';
  videoDuration?: 'any' | 'short' | 'medium' | 'long';
  publishedAfter?: string;
  limit: number;
  cursor?: string;
}): Promise<Page<VideoSummary>> {
  const params = {
    part: 'snippet',
    q: options.query,
    type: 'video',
    order: options.order ?? 'relevance',
    videoDuration: options.videoDuration ?? 'any',
    publishedAfter: options.publishedAfter,
    maxResults: Math.min(options.limit, 50),
    pageToken: options.cursor,
  } as Record<string, string | number | undefined>;
  const cacheKey = JSON.stringify(params);
  let cached: Page<VideoSummary> | undefined;
  try {
    cached = await readSearchCache<Page<VideoSummary>>(cacheKey);
  } catch {
    // Cache is best-effort; the API is authoritative.
  }
  if (cached) return cached;

  const response = await request<SearchResponse>('search.list', params);
  const result: Page<VideoSummary> = {
    items: (response.items ?? []).map(toVideoSummary).filter((v): v is VideoSummary => Boolean(v)),
    nextCursor: response.nextPageToken,
    totalResults: response.pageInfo?.totalResults,
  };
  try {
    await writeSearchCache(cacheKey, result);
  } catch {
    // Ignore cache write failures.
  }
  return result;
}

export async function getChannelInfo(channelId: string, recentLimit = 5): Promise<ChannelInfo> {
  const response = await request<ChannelListResponse>('channels.list', {
    part: 'snippet,contentDetails,statistics',
    id: channelId,
    maxResults: 1,
  });
  const item = response.items?.[0];
  if (!item) throw new ToolError('not_found', `Channel ${channelId} was not found.`, 'Check the channel id.');
  const uploadsPlaylistId = item.contentDetails?.relatedPlaylists?.uploads;
  let recentUploads: VideoSummary[] = [];
  if (uploadsPlaylistId) {
    const uploads = await request<PlaylistItemsResponse>('playlistItems.list', {
      part: 'snippet',
      playlistId: uploadsPlaylistId,
      maxResults: Math.min(recentLimit, 50),
    });
    recentUploads = (uploads.items ?? []).flatMap((entry) => {
      const videoId = entry.snippet?.resourceId?.videoId;
      if (!videoId) return [];
      return [{
        videoId,
        title: entry.snippet?.title ?? '',
        channelId: entry.snippet?.channelId ?? '',
        channelTitle: entry.snippet?.channelTitle ?? '',
        publishedAt: entry.snippet?.publishedAt ?? '',
        description: entry.snippet?.description ?? '',
      }];
    });
  }
  return {
    id: item.id,
    title: item.snippet?.title ?? '',
    description: item.snippet?.description ?? '',
    customUrl: item.snippet?.customUrl,
    publishedAt: item.snippet?.publishedAt ?? '',
    subscriberCount: item.statistics?.subscriberCount,
    viewCount: item.statistics?.viewCount,
    videoCount: item.statistics?.videoCount,
    uploadsPlaylistId,
    recentUploads,
  };
}

export async function getVideoComments(options: {
  videoId: string;
  order?: 'time' | 'relevance';
  limit: number;
  cursor?: string;
  repliesOf?: string;
}): Promise<Page<CommentSummary>> {
  if (options.repliesOf) {
    const response = await request<CommentsResponse>('comments.list', {
      part: 'snippet',
      parentId: options.repliesOf,
      maxResults: Math.min(options.limit, 100),
      pageToken: options.cursor,
      textFormat: 'plainText',
    });
    return {
      items: (response.items ?? []).map((item) => ({
        id: item.id,
        author: item.snippet?.authorDisplayName ?? '',
        text: item.snippet?.textOriginal ?? '',
        likeCount: item.snippet?.likeCount,
        publishedAt: item.snippet?.publishedAt ?? '',
      })),
      nextCursor: response.nextPageToken,
    };
  }

  const response = await request<CommentThreadsResponse>('commentThreads.list', {
    part: 'snippet',
    videoId: options.videoId,
    order: options.order ?? 'relevance',
    maxResults: Math.min(options.limit, 100),
    pageToken: options.cursor,
    textFormat: 'plainText',
  });
  return {
    items: (response.items ?? []).map((item) => ({
      id: item.snippet?.topLevelComment?.id ?? item.id,
      author: item.snippet?.topLevelComment?.snippet?.authorDisplayName ?? '',
      text: item.snippet?.topLevelComment?.snippet?.textOriginal ?? '',
      likeCount: item.snippet?.topLevelComment?.snippet?.likeCount,
      publishedAt: item.snippet?.topLevelComment?.snippet?.publishedAt ?? '',
      replyCount: item.snippet?.totalReplyCount,
    })),
    nextCursor: response.nextPageToken,
  };
}

export async function searchChannels(options: {
  query: string;
  limit: number;
  cursor?: string;
}): Promise<Page<{ channelId: string; title: string; description: string; publishedAt: string }>> {
  const params = {
    part: 'snippet',
    q: options.query,
    type: 'channel',
    maxResults: Math.min(options.limit, 50),
    pageToken: options.cursor,
  } as Record<string, string | number | undefined>;
  const cacheKey = JSON.stringify(params);
  let cached: Page<{ channelId: string; title: string; description: string; publishedAt: string }> | undefined;
  try {
    cached = await readSearchCache(cacheKey);
  } catch {
    // best effort
  }
  if (cached) return cached;

  const response = await request<SearchResponse>('search.list', params);
  const result = {
    items: (response.items ?? []).flatMap((item) => {
      const channelId = item.id?.channelId;
      if (!channelId) return [];
      return [{
        channelId,
        title: item.snippet?.title ?? '',
        description: item.snippet?.description ?? '',
        publishedAt: item.snippet?.publishedAt ?? '',
      }];
    }),
    nextCursor: response.nextPageToken,
    totalResults: response.pageInfo?.totalResults,
  };
  try {
    await writeSearchCache(cacheKey, result);
  } catch {
    // best effort
  }
  return result;
}

export async function listSubscriptions(options: {
  limit: number;
  cursor?: string;
  accessToken: string;
}): Promise<Page<SubscriptionSummary>> {
  const response = await request<SubscriptionsResponse>(
    'subscriptions.list',
    {
      part: 'snippet,contentDetails',
      mine: true,
      order: 'relevance',
      maxResults: Math.min(options.limit, 50),
      pageToken: options.cursor,
    },
    options.accessToken,
  );
  return {
    items: (response.items ?? []).map((item) => ({
      id: item.id,
      channelId: item.snippet?.resourceId?.channelId ?? '',
      title: item.snippet?.title ?? '',
      description: item.snippet?.description ?? '',
      newItemCount: item.contentDetails?.newItemCount ?? 0,
      totalItemCount: item.contentDetails?.totalItemCount,
    })),
    nextCursor: response.nextPageToken,
  };
}

/**
 * No Data API "subscription feed" endpoint exists. Walk the owner's
 * subscriptions, resolve each uploads playlist, then page newest-first until
 * the page is entirely older than the cutoff.
 */
export async function getSubscriptionsFeed(options: {
  accessToken: string;
  since: string;
  limit: number;
  maxChannels?: number;
}): Promise<{ items: VideoSummary[]; since: string; scannedChannels: number }> {
  const subscriptions = await request<SubscriptionsResponse>(
    'subscriptions.list',
    { part: 'snippet,contentDetails', mine: true, maxResults: 50, order: 'relevance' },
    options.accessToken,
  );
  const channelIds = (subscriptions.items ?? [])
    .map((item) => item.snippet?.resourceId?.channelId)
    .filter((id): id is string => Boolean(id))
    .slice(0, options.maxChannels ?? 50);

  if (channelIds.length === 0) return { items: [], since: options.since, scannedChannels: 0 };

  const channels = await request<ChannelListResponse>(
    'channels.list',
    { part: 'contentDetails', id: channelIds.join(','), maxResults: 50 },
    options.accessToken,
  );
  const uploadsIds = (channels.items ?? [])
    .map((item) => item.contentDetails?.relatedPlaylists?.uploads)
    .filter((id): id is string => Boolean(id));

  const cutoff = Date.parse(options.since);
  const collected: VideoSummary[] = [];

  for (const playlistId of uploadsIds) {
    let pageToken: string | undefined;
    let stop = false;
    for (let page = 0; page < 10 && !stop; page += 1) {
      const uploads = await request<PlaylistItemsResponse>(
        'playlistItems.list',
        {
          part: 'snippet',
          playlistId,
          maxResults: 50,
          pageToken,
        },
        options.accessToken,
      );
      for (const entry of uploads.items ?? []) {
        const published = Date.parse(entry.snippet?.publishedAt ?? '');
        if (Number.isNaN(published) || published < cutoff) {
          stop = true;
          continue;
        }
        const videoId = entry.snippet?.resourceId?.videoId;
        if (!videoId) continue;
        collected.push({
          videoId,
          title: entry.snippet?.title ?? '',
          channelId: entry.snippet?.channelId ?? '',
          channelTitle: entry.snippet?.channelTitle ?? '',
          publishedAt: entry.snippet?.publishedAt ?? '',
          description: entry.snippet?.description ?? '',
        });
      }
      pageToken = uploads.nextPageToken;
      if (!pageToken) stop = true;
    }
  }

  collected.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return {
    items: collected.slice(0, options.limit),
    since: options.since,
    scannedChannels: uploadsIds.length,
  };
}

/** Exposed for the pass-2 write tools that need the owner's channel id. */
export async function getMyChannelId(accessToken: string): Promise<string> {
  const response = await request<ChannelListResponse>(
    'channels.list',
    { part: 'id', mine: true },
    accessToken,
  );
  const id = response.items?.[0]?.id;
  if (!id) throw new ToolError('auth_required', 'No channel found for this Google account.', 'Authorize the account that owns the channel.');
  return id;
}
