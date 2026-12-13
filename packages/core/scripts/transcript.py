#!/usr/bin/env python3
"""Free transcript fetcher backed by jdepoix/youtube-transcript-api.

Usage:
  python transcript.py VIDEO_ID [comma,separated,languages]

Prints a single JSON object on stdout:
  {"segments":[{"text":...,"start":...,"duration":...}],"language":"en","generated":false}
or, on failure:
  {"error":"..."}  (exit code 1)

This is intentionally run locally (stdio MCP / MCP Inspector). Vercel functions
run from datacenter IPs that YouTube usually blocks; the TypeScript adapter
returns a structured error there instead.
"""

import json
import sys

from youtube_transcript_api import YouTubeTranscriptApi


def pick_transcript(listing, languages):
    """Prefer manual captions in the requested languages, then generated ones."""
    for finder in ("find_manually_created_transcript", "find_generated_transcript"):
        for lang in languages:
            try:
                return getattr(listing, finder)([lang])
            except Exception:
                continue
    # Finally accept any available captions, manual first.
    try:
        available = list(listing.languages())
    except Exception:
        available = []
    for finder in ("find_manually_created_transcript", "find_generated_transcript"):
        if available:
            try:
                return getattr(listing, finder)(available)
            except Exception:
                continue
    return None


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "missing video id"}))
        return 1

    video_id = sys.argv[1]
    languages = (
        [part.strip() for part in sys.argv[2].split(",") if part.strip()]
        if len(sys.argv) > 2
        else ["en"]
    )

    try:
        api = YouTubeTranscriptApi()
        listing = api.list(video_id)
        transcript = pick_transcript(listing, languages)
        if transcript is None:
            print(json.dumps({"error": "no captions available for this video"}))
            return 1

        snippets = transcript.fetch()
        segments = []
        for snippet in snippets:
            if isinstance(snippet, dict):
                text, start, duration = (
                    snippet.get("text", ""),
                    snippet.get("start", 0),
                    snippet.get("dur", snippet.get("duration", 0)),
                )
            else:
                text, start, duration = snippet.text, snippet.start, snippet.duration
            segments.append(
                {"text": str(text), "start": float(start), "duration": float(duration)}
            )

        language = getattr(transcript, "language_code", None) or languages[0]
        generated = bool(getattr(transcript, "is_generated", False))
        print(
            json.dumps(
                {"segments": segments, "language": language, "generated": generated}
            )
        )
        return 0
    except Exception as exc:  # noqa: BLE001 - upstream errors become JSON
        print(json.dumps({"error": str(exc)}))
        return 1


if __name__ == "__main__":
    sys.exit(main())
