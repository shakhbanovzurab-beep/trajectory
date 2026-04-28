---
title: "Test-Production Environment Gap"
aliases: [test-env-divergence, fakeredis-gap, test-fidelity]
tags: [testing, infrastructure, debugging, architecture]
sources:
  - "daily/2026-04-17.md"
created: 2026-04-17
updated: 2026-04-17
---

# Test-Production Environment Gap

The Trajectory test suite uses substitute infrastructure components that create behavioral divergence from the production environment. Specifically: `fakeredis` replaces Redis, `bcrypt` uses 4 hash rounds instead of the production default, and SSL/TLS is disabled. These substitutions improve test speed but mean that passing tests confirm test-environment behavior, not production behavior.

## Key Points

- `fakeredis` replaces real Redis — cache behavior, connection pooling, pub/sub timing, and Redis-specific edge cases are untested
- `bcrypt` uses 4 rounds in tests vs. production's default (typically 12) — timing-dependent code paths behave differently, and any rate-limiting tied to hashing duration is not accurately tested
- SSL/TLS is disabled — certificate validation, HTTPS redirects, and secure cookie behavior are not exercised
- These substitutions are standard practice for test execution speed but must be explicitly acknowledged when interpreting test results
- The gap means a green test suite is necessary but not sufficient — staging deployment with production-equivalent infrastructure is required for confidence

## Details

Test environment substitutions exist on a spectrum from harmless to dangerous. At the harmless end, using an in-memory SQLite database instead of PostgreSQL for simple CRUD tests is unlikely to mask bugs if the ORM abstracts the SQL dialect correctly. At the dangerous end, replacing Redis with an in-memory mock changes the concurrency model entirely — `fakeredis` is single-process and single-threaded, while production Redis handles concurrent connections with its own event loop. Any code that depends on Redis's atomicity guarantees (e.g., `WATCH`/`MULTI` transactions, Lua scripts, or pub/sub message ordering) may pass tests with `fakeredis` but fail under production concurrency.

The `bcrypt` rounds reduction (4 vs. 12) is primarily a speed optimization — each additional round doubles the hashing time, so 4 rounds is approximately 256x faster than 12. This is appropriate for tests that simply need to verify password matching logic. However, if any application code is sensitive to the duration of the hashing operation (e.g., a timeout that fires during slow hashing, or a rate limiter that accounts for server-side processing time), the test behavior diverges from production. In Trajectory, the rate limiting added during the security audit (login 5/min, register 3/min) measures request rate independent of hashing time, so this specific gap is likely benign.

The SSL/TLS gap is the most commonly accepted test-environment divergence. Most web frameworks test HTTP behavior directly without the TLS layer, and the TLS termination in production is typically handled by a reverse proxy (nginx) rather than the application server. However, any application-level code that checks `request.url.scheme` or sets `Secure` cookie flags may behave differently when TLS is absent. The CSP header added to Trajectory's `index.html` during the security audit specifically needs browser-level verification because CSP enforcement interacts with the browser's security context, which cannot be tested without an actual browser environment — hence the action item for a CSP browser smoke test on staging.

## Related Concepts

- [[concepts/test-coverage-honesty]] - The fidelity gap compounds the breadth gap — even tested endpoints may not behave identically in production
- [[concepts/industrial-maturity-rating]] - Test environment divergence is one of the acknowledged gaps at the 9/10 maturity level
- [[concepts/trajectory-security-audit]] - CSP header added but not browser-verified due to test environment limitations

## Sources

- [[daily/2026-04-17.md]] - Session (18:41): Tests use fakeredis/bcrypt-rounds=4/no-SSL — identified as different code paths than production; CSP header needs manual staging smoke test
