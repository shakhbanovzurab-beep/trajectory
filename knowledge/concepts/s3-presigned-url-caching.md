---
title: "S3 Presigned URL Caching"
aliases: [presigned-url-cache, s3-url-ttl-cache]
tags: [s3, performance, caching, backend]
sources:
  - "daily/2026-04-13.md"
created: 2026-04-13
updated: 2026-04-13
---

# S3 Presigned URL Caching

The Trajectory backend generates AWS S3 presigned URLs for every message attachment without caching, resulting in approximately 50 S3 API calls per page load in attachment-heavy channels. An in-memory TTL cache with a 50-minute expiry (presigned URLs typically expire in 1 hour) eliminates redundant API calls.

## Key Points

- Each message with an attachment triggers a separate S3 `generate_presigned_url` call via `s3_service.py`
- No caching layer exists, so the same file's URL is regenerated on every request
- Proposed fix: in-memory dict-based TTL cache with ~50 minute lifetime (under the 1-hour presigned URL expiry)
- Alternative: if an nginx reverse proxy at `/s3/` is in use, presigned URLs may be unnecessary entirely since URLs become static
- This is Phase 2 of the chat performance optimization plan

## Details

Presigned URLs are time-limited signed URLs that grant temporary access to private S3 objects. In Trajectory, `s3_service.py` generates these URLs for every attachment reference in every message returned by the API. When loading a channel with 50 messages containing attachments, this means 50 synchronous calls to the S3 API just for URL generation, adding significant latency to every page load and scroll event.

The fix involves adding a simple Python dict-based cache keyed by the S3 object key, with each entry storing the generated URL and a timestamp. Before generating a new URL, the service checks the cache; if a valid (non-expired) entry exists, it returns the cached URL. The TTL should be set to approximately 50 minutes to provide a safety margin before the default 1-hour presigned URL expiration.

An even simpler approach exists if the deployment uses an nginx reverse proxy that forwards `/s3/` paths directly to the S3 bucket. In that case, the URLs are static paths rather than signed URLs, and no caching or signing is needed at all — the nginx proxy handles authentication at the infrastructure level. As of 2026-04-13, Phase 2 has not been implemented pending investigation of whether the nginx `/s3/` proxy is in use.

A related S3 optimization was implemented separately: `@lru_cache(maxsize=512)` was added to the `_resolve_bucket` helper in `s3_service.py`, eliminating repeated `head_object` calls to S3 when resolving which bucket contains a given object. This is not a replacement for presigned URL caching but addresses a different source of redundant S3 API calls.

## Related Concepts

- [[concepts/chat-performance-optimization-plan]] - This is Phase 2 of the optimization plan
- [[concepts/database-indexing-chat-tables]] - Phase 1 addresses the database layer; this addresses the storage layer

## Sources

- [[daily/2026-04-13.md]] - Performance audit found ~50 uncached S3 API calls per page load as the #2 bottleneck
