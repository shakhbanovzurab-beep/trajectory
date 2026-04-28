---
title: "Chat Performance Optimization Plan"
aliases: [messaging-performance-plan, chat-optimization-phases]
tags: [performance, architecture, planning]
sources:
  - "daily/2026-04-13.md"
created: 2026-04-13
updated: 2026-04-13
---

# Chat Performance Optimization Plan

A four-phase plan to optimize Trajectory messaging performance, addressing database, storage, frontend, and query layers. The phases are ordered by impact-to-effort ratio, with database indexing providing the highest immediate payoff.

## Key Points

- **Phase 1 (Database Indexes):** 5 composite indexes on message, conversation, and reaction tables — zero code changes, instant effect
- **Phase 2 (S3 URL Caching):** In-memory TTL cache for presigned URLs, eliminating ~50 redundant S3 API calls per page load
- **Phase 3 (Frontend Virtualization):** react-virtuoso for message list windowing, plus 500-message cache cap per channel
- **Phase 4 (Query & Processing):** JOIN reactions into message queries, async ffmpeg transcoding for uploads
- Recommended execution order follows the phase numbering — each phase builds on the previous

## Implementation Status

As of 2026-04-13:

| Phase | Status | Notes |
|-------|--------|-------|
| Phase 1 (Indexes) | **Partial** | Only `idx_channel_messages_channel_id` created; 4 remaining indexes not yet added |
| Phase 2 (S3 Caching) | **Not started** | Need to verify if nginx `/s3/` proxy makes presigned URLs unnecessary |
| Phase 3 (Virtualization) | **Complete** | GroupedVirtuoso in Channels.tsx and DirectMessages.tsx, React.memo + useCallback |
| Phase 4 (Query/Processing) | **Not started** | JOIN reactions and async ffmpeg still pending |

Additional optimizations implemented outside the original plan: `deleted_for` filter pushed from Python to SQL, `@lru_cache(maxsize=512)` on `_resolve_bucket` in S3 service, nginx gzip compression on HTTPS server block, `preload="none"` on video elements.

## Details

The plan emerged from a comprehensive performance audit of the Trajectory messaging system on 2026-04-13. The audit examined both backend (`channels.py`, `s3_service.py`, database schema in `db_ddl.py`) and frontend (`Channels.tsx`, `chatCache.ts`) components.

Seven specific bottlenecks were identified and categorized by severity. The four critical issues (missing indexes, uncached presigned URLs, no DOM virtualization, extra reaction queries) were grouped into the first three phases. Three medium-severity issues (missing conversation index, synchronous ffmpeg, unbounded cache) were distributed across the phases where they fit naturally.

The phasing strategy prioritizes changes that require no application code modifications (Phase 1) before moving to backend changes (Phase 2), then frontend changes (Phase 3), and finally deeper refactors (Phase 4). This ordering minimizes risk while delivering the largest performance improvements first. Notably, Phase 3 was implemented before Phase 1 was complete, demonstrating that the phases can be executed in parallel when resources allow.

Key files affected across all phases: `db_ddl.py` (schema/indexes), `s3_service.py` (URL caching), `channels.py` (reaction queries, transcoding), `Channels.tsx` (virtualization), `chatCache.ts` (cache limits).

## Related Concepts

- [[concepts/database-indexing-chat-tables]] - Phase 1: Database indexes
- [[concepts/s3-presigned-url-caching]] - Phase 2: S3 URL caching
- [[concepts/message-list-virtualization]] - Phase 3: Frontend virtualization
- [[concepts/sql-reaction-query-optimization]] - Phase 4: Query and processing optimizations
- [[concepts/sql-filter-pushdown]] - Bonus optimization: deleted_for filter moved to SQL
- [[concepts/component-extraction-closure-pitfalls]] - Lesson learned during Phase 3 implementation

## Sources

- [[daily/2026-04-13.md]] - Performance audit produced the 4-phase plan; implementation session completed Phase 3 and partial Phase 1
