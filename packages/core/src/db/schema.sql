-- Durable state for the MCP hub. Create the `mcp_hub` database first, then run
-- this file against it (see README).

-- One encrypted Google refresh token per user. Pass 1 only ever stores the
-- owner's row. AES-GCM ciphertext/iv/tag are base64 strings.
CREATE TABLE IF NOT EXISTS google_tokens (
  user_id            text PRIMARY KEY,
  refresh_ciphertext text NOT NULL,
  refresh_iv         text NOT NULL,
  refresh_tag        text NOT NULL,
  updated_at         timestamptz NOT NULL DEFAULT now()
);

-- Transcripts are expensive and upstream access is unreliable, so keep them
-- for 24 hours. `generated` records whether auto-generated captions were used.
CREATE TABLE IF NOT EXISTS transcript_cache (
  video_id   text NOT NULL,
  language   text NOT NULL,
  generated  boolean NOT NULL DEFAULT false,
  segments   jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, language)
);

CREATE INDEX IF NOT EXISTS transcript_cache_fetched_at_idx
  ON transcript_cache (fetched_at);

-- Data API `search.list` costs 100 quota units per call; cache each distinct
-- query for 24 hours.
CREATE TABLE IF NOT EXISTS search_cache (
  cache_key  text PRIMARY KEY,
  payload    jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS search_cache_fetched_at_idx
  ON search_cache (fetched_at);
