---
title: "N+1 Query Systematic Debt"
aliases: [selectinload-debt, n-plus-one-fix, eager-loading-gap]
tags: [database, performance, backend, sqlalchemy, technical-debt]
sources:
  - "daily/2026-04-17.md"
  - "daily/2026-04-13.md"
created: 2026-04-17
updated: 2026-04-17
---

# N+1 Query Systematic Debt

Prior to 2026-04-17, the Trajectory codebase contained zero uses of SQLAlchemy's `selectinload` (or any eager loading strategy), meaning every relationship traversal triggered a lazy-load query. The first fix was applied to `get_user_orders`, and remaining hot paths (messages, employer queries) are identified as pending work requiring 2-3 days of effort.

## Key Points

- 0 `selectinload` calls existed in the entire Trajectory codebase before the 2026-04-17 fix — every ORM relationship was lazy-loaded by default
- The first fix applied `selectinload` to `get_user_orders` in the shop module, eliminating N+1 queries when loading orders with their related items
- Remaining hot paths identified for N+1 fixes: message loading (reactions, attachments) and employer queries
- This is systematic performance debt, not an isolated bug — the pattern affects every endpoint that traverses ORM relationships
- Estimated 2-3 days of work to audit and fix remaining hot paths across the backend

## Details

SQLAlchemy's default relationship loading strategy is "lazy loading" — when a query fetches a list of parent objects and code subsequently accesses a relationship attribute on each parent, SQLAlchemy issues a separate SELECT query per parent to fetch the related objects. For a list of N parents, this produces N+1 total queries (1 for the parents, N for the children). This pattern is invisible in small datasets and development environments but becomes a serious performance bottleneck at scale.

The Trajectory codebase had never adopted eager loading strategies, meaning the N+1 pattern was present on every endpoint that returned objects with relationships. The `get_user_orders` endpoint was chosen as the first fix because shop orders have multiple relationships (order items, payment records, delivery info) that are always needed when displaying an order — making it a clear candidate for `selectinload`. The fix adds `selectinload(Order.items)` (and similar for other relationships) to the query options, causing SQLAlchemy to fetch all related items in a single additional query using `SELECT ... WHERE parent_id IN (...)` rather than one query per parent.

The remaining hot paths follow the same pattern. Message loading in `channels.py` fetches messages and then separately fetches reactions — this was already identified in [[concepts/sql-reaction-query-optimization]] as the Phase 4 JOIN optimization. Employer queries in the job module traverse company → vacancies → applicants relationships that are all lazy-loaded. Each of these requires auditing the endpoint to determine which relationships are consistently accessed and adding the appropriate eager loading strategy (`selectinload` for collections, `joinedload` for single-value relationships).

## Related Concepts

- [[concepts/sql-reaction-query-optimization]] - The reaction N+1 pattern identified on 2026-04-13, now part of the broader systematic debt
- [[concepts/chat-performance-optimization-plan]] - Phase 4 includes the reaction JOIN optimization, which is a specific instance of this broader N+1 debt
- [[concepts/database-indexing-chat-tables]] - Indexes mitigate N+1 query latency but do not eliminate the extra round-trips
- [[concepts/industrial-maturity-rating]] - The selectinload fix was part of the 9/10 push

## Sources

- [[daily/2026-04-17.md]] - Session (18:41): 0 selectinload in codebase before fix; first fix applied to get_user_orders; remaining hot paths (messages, employer) identified as 2-3 day effort
- [[daily/2026-04-13.md]] - Performance audit identified reaction N+1 as bottleneck #4
