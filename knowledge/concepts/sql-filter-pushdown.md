---
title: "SQL Filter Pushdown"
aliases: [filter-pushdown, python-to-sql-filter]
tags: [database, performance, sql, backend]
sources:
  - "daily/2026-04-13.md"
created: 2026-04-13
updated: 2026-04-13
---

# SQL Filter Pushdown

Moving data filtering logic from application code (Python) into SQL queries reduces the amount of data transferred from the database to the application layer. In Trajectory, the `deleted_for` filter on direct messages was relocated from Python post-processing to a SQL `WHERE` clause, reducing both network transfer and memory usage.

## Key Points

- The `deleted_for` filter was originally applied in Python after fetching all messages from the database
- Moving it into the SQL query means the database excludes these rows before sending results over the wire
- This reduces data transfer volume, application memory usage, and Python processing time
- The optimization is particularly impactful for conversations with many soft-deleted messages
- General principle: filter as close to the data source as possible

## Details

Soft-delete patterns in messaging applications mark messages as deleted for specific users without removing them from the database. The naive implementation fetches all messages and then filters in application code, which is wasteful because the database has all the information needed to exclude these rows.

In the Trajectory direct messaging system, messages have a `deleted_for` field that tracks which users have deleted the message from their view. Previously, the backend fetched all messages for a conversation and then filtered out messages where the requesting user appeared in `deleted_for`. By adding a `WHERE` condition to the SQL query (e.g., `WHERE NOT (deleted_for @> ARRAY[user_id])` or equivalent), the database handles the filtering using its query engine, which is optimized for this kind of operation and can leverage indexes.

This pattern — pushing filters from the application layer down into SQL — is a general performance principle. It applies whenever the database can evaluate the filter condition without needing application-specific logic. The savings compound with table size: the larger the table, the more rows are excluded before serialization and network transfer.

## Related Concepts

- [[concepts/database-indexing-chat-tables]] - Indexes complement filter pushdown by making the pushed-down WHERE clauses faster
- [[concepts/chat-performance-optimization-plan]] - Part of the broader optimization effort during Phase 3 implementation

## Sources

- [[daily/2026-04-13.md]] - Implemented during the chat optimization session; `deleted_for` filter moved from Python to SQL to reduce data transferred from database
