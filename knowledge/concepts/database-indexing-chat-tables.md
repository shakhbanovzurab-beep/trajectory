---
title: "Database Indexing for Chat Tables"
aliases: [chat-indexes, message-table-indexes]
tags: [database, performance, postgresql, indexing]
sources:
  - "daily/2026-04-13.md"
created: 2026-04-13
updated: 2026-04-13
---

# Database Indexing for Chat Tables

The Trajectory messaging system requires specific composite indexes on message and conversation tables to avoid full table scans during paginated message loading. Without these indexes, every scroll or channel load triggers a sequential scan across the entire table, which becomes the single biggest performance bottleneck as message volume grows.

## Key Points

- `channel_messages` needs a composite index on `(channel_id, id DESC)` to support paginated loading sorted by recency
- `direct_messages` needs a composite index on `(conversation_id, id DESC)` for the same reason
- `direct_conversations` needs an index on `(user1_id, user2_id)` for conversation lookup
- Reaction tables (`channel_message_reactions`, `direct_message_reactions`) need indexes on `message_id` to avoid N+1 query overhead
- These indexes provide immediate performance gains without any application code changes

## Details

The Trajectory backend uses a dual-table architecture for messaging: `channel_messages` for group channels and `direct_messages` for 1:1 conversations. Both tables are queried with a `WHERE channel_id = ? ORDER BY id DESC LIMIT ?` pattern (or equivalent for DMs), which without an index requires PostgreSQL to scan the entire table, sort the results, and then return the page.

Adding a composite index with `id DESC` as the second column means PostgreSQL can satisfy both the filter and the sort order directly from the index using a backward index scan, reducing query time from O(n) to O(log n). For reaction tables, the per-message lookup pattern means each batch of messages triggers additional queries filtered by `message_id`, making indexes on those columns critical for avoiding multiplied latency.

The recommended indexes are:

```sql
CREATE INDEX idx_channel_messages_channel_id ON channel_messages(channel_id, id DESC);
CREATE INDEX idx_direct_messages_conversation_id ON direct_messages(conversation_id, id DESC);
CREATE INDEX idx_direct_conversations_users ON direct_conversations(user1_id, user2_id);
CREATE INDEX idx_channel_message_reactions_msg ON channel_message_reactions(message_id);
CREATE INDEX idx_direct_message_reactions_msg ON direct_message_reactions(message_id);
```

These are defined in Phase 1 of the chat performance optimization plan and are intended to be added to `db_ddl.py`.

**Implementation status (2026-04-13):** Only `idx_channel_messages_channel_id` has been created so far. The remaining four indexes (`direct_messages`, `direct_conversations`, and both reaction table indexes) have not yet been added to the schema.

## Related Concepts

- [[concepts/chat-performance-optimization-plan]] - The phased optimization plan that prioritizes indexing as Phase 1
- [[concepts/sql-reaction-query-optimization]] - Reaction queries that benefit from these indexes

## Sources

- [[daily/2026-04-13.md]] - Performance audit identified missing indexes as the #1 bottleneck causing full table scans on every message load
