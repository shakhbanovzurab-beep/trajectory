---
title: "SQL Reaction Query Optimization"
aliases: [reaction-join-optimization, n-plus-one-reactions]
tags: [database, performance, sql, backend]
sources:
  - "daily/2026-04-13.md"
  - "daily/2026-04-17.md"
created: 2026-04-13
updated: 2026-04-17
---

# SQL Reaction Query Optimization

The Trajectory messaging backend issues two additional SQL queries per message batch to fetch reactions, resulting in an N+1-style pattern on every scroll event. The recommended optimization is to merge reaction fetching into the main message query using a JOIN, reducing three round-trips to one.

## Key Points

- Each message batch load triggers 2 extra queries to `channel_message_reactions` and `direct_message_reactions`
- This creates unnecessary database round-trips on every scroll or channel load
- The fix is to JOIN reactions into the primary message query, returning reactions alongside messages in a single query
- Adding indexes on `message_id` columns (Phase 1) provides immediate relief; the JOIN optimization (Phase 4) eliminates the extra queries entirely
- Asynchronous ffmpeg transcoding for audio/video uploads is a separate Phase 4 item that also reduces request latency

## Details

The current `channels.py` implementation follows a multi-step pattern: first it queries for a batch of messages, then it issues separate queries to fetch reactions for those messages. While this is a common and simple pattern, it adds latency proportional to the number of round-trips to the database. For each scroll event loading a new batch, the backend makes at minimum 3 queries: one for messages, one for channel message reactions, and one for direct message reactions.

By restructuring the query to use a LEFT JOIN between the messages table and the reactions table, all data can be fetched in a single query. The application code then groups reactions by message ID in Python rather than delegating that grouping to separate queries. This pattern reduces database round-trip latency and allows the database to optimize the query plan holistically.

A related Phase 4 optimization addresses synchronous ffmpeg transcoding in `channels.py`. Currently, audio and video uploads block the HTTP request while ffmpeg processes the file. Moving this to a background task (e.g., via asyncio or a task queue) frees the request to return immediately with a processing status, improving perceived upload speed.

## Related Concepts

- [[concepts/database-indexing-chat-tables]] - Indexes on reaction tables provide immediate improvement before the JOIN refactor
- [[concepts/chat-performance-optimization-plan]] - This is part of Phase 4 (additional optimizations)
- [[concepts/n-plus-one-query-systematic-debt]] - Reaction N+1 is one instance of the broader zero-selectinload debt across the codebase

## Sources

- [[daily/2026-04-13.md]] - Performance audit identified 2 extra reaction queries per batch as the #4 bottleneck; recommended JOIN consolidation and async transcoding
- [[daily/2026-04-17.md]] - Confirmed as part of systematic N+1 debt; 0 selectinload in entire codebase prior to first fix on get_user_orders
