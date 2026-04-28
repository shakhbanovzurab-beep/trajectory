---
title: "SQL LIKE Injection Prevention"
aliases: [escape-like, ilike-injection, sql-like-escape]
tags: [security, backend, sql, input-validation]
sources:
  - "daily/2026-04-16.md"
created: 2026-04-16
updated: 2026-04-16
---

# SQL LIKE Injection Prevention

SQL `LIKE` and `ILIKE` operators treat `%` and `_` as wildcards. User input passed directly into `LIKE` clauses without escaping these characters allows attackers to craft search queries that return all rows (`%`) or match unintended patterns. The Trajectory security audit on 2026-04-16 introduced an `escape_like()` helper function applied to all 30+ `ilike` calls across 14 backend files.

## Key Points

- `%` in `LIKE`/`ILIKE` matches any sequence of characters; `_` matches any single character — both must be escaped in user input
- An `escape_like()` helper function escapes `%`, `_`, and `\` (the escape character itself) in user-provided search terms
- Applied to 30+ `ilike` calls across 14 backend files covering search, filtering, and autocomplete features
- This is distinct from parameterized queries (which prevent standard SQL injection) — parameterized queries do not escape LIKE-specific wildcards within the parameter value
- Without escaping, a user searching for `%` would match every row in the table, potentially exposing data and causing performance issues

## Details

Standard SQL injection prevention uses parameterized queries (or ORM query builders) to separate SQL structure from data values. This prevents an attacker from breaking out of a string literal and injecting arbitrary SQL. However, parameterized queries pass the user's value as-is into the query — and when that query uses `LIKE` or `ILIKE`, the wildcard characters `%` and `_` within the value retain their special meaning.

For example, the query `SELECT * FROM users WHERE name ILIKE '%' || $1 || '%'` with a parameterized value of `%` would produce an effective pattern matching every row. Similarly, `_` as input matches any single character, and combining these with other characters allows pattern-based data extraction. While not as severe as arbitrary SQL injection (the attacker cannot execute arbitrary statements), LIKE injection can cause data leakage (returning rows the user should not see via overly broad matches) and denial of service (complex patterns on large tables can be expensive to evaluate).

The `escape_like()` helper performs three replacements in order: first `\` to `\\` (escape the escape character), then `%` to `\%`, then `_` to `\_`. The order matters — escaping `\` first prevents double-escaping. The escaped string is then safe to use as a `LIKE` operand because the database will treat `%` and `_` as literal characters rather than wildcards. In Trajectory, this helper was applied uniformly to all `ilike` calls in the codebase — search endpoints, autocomplete, admin filtering, and any other feature that allows user-controlled text to appear in a `LIKE` clause.

The 14 files modified span the full backend API surface: admin endpoints, vacancy search, candidate filtering, shop product search, channel search, and notification filtering. The systematic application across all files was important — a single unescaped `ilike` call would leave that specific feature vulnerable even if all others were fixed.

## Related Concepts

- [[concepts/trajectory-security-audit]] - LIKE injection prevention was one of the medium-severity fixes in the security audit
- [[concepts/sandbox-hardening]] - Another input validation pattern from the same audit, operating at the Python execution layer
- [[concepts/sql-filter-pushdown]] - Related SQL optimization pattern; both involve modifying how queries handle user-facing data

## Sources

- [[daily/2026-04-16.md]] - Session (21:13): escape_like() helper created and applied to all 30+ ilike calls across 14 backend files as part of SQL injection prevention
