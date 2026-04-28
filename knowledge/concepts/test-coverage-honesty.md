---
title: "Test Coverage Honesty"
aliases: [test-count-vs-quality, 107-tests-analysis, coverage-reality]
tags: [testing, quality, architecture, honesty]
sources:
  - "daily/2026-04-17.md"
created: 2026-04-17
updated: 2026-04-17
---

# Test Coverage Honesty

On 2026-04-17, an honest assessment of the Trajectory test suite revealed that 107 green tests cover approximately 15-20% of the application's 531 endpoints. While critical SaaS paths (authentication, payments, core CRUD) are well-covered, entire modules — parser, admin panel, livestream, interview AI — have 0% test coverage. The key lesson: test count alone does not prove application quality.

## Key Points

- 107 tests across the Trajectory backend and frontend, covering ~15-20% of 531 API endpoints
- Critical SaaS paths are well-covered: authentication, JWT refresh, payment flows, core user/employer CRUD
- Modules at 0% coverage: shop parser (5 publisher-specific parsers), admin panel features, livestream (LiveKit integration), interview AI
- Real validation requires staging deployment + Sentry DSN + k6 load baseline + CSP browser smoke test — not more test count
- Tests use substitute infrastructure (fakeredis, bcrypt rounds=4, no SSL) that diverges from production — passing tests confirm test-environment behavior, not production behavior

## Details

The user asked whether 107 green tests "prove" that the application works. The honest answer was no — those 107 tests prove exactly those 107 scenarios in a test environment that differs from production. The gap between test coverage and production confidence has two dimensions: breadth (which endpoints are tested) and fidelity (how closely the test environment matches production).

On breadth, the 531-endpoint surface area means 107 tests provide sparse coverage. The covered paths were chosen deliberately — authentication flows, JWT token lifecycle, payment processing, and core data operations represent the highest-risk, highest-value functionality. However, the shop parser module (which scrapes 5 different publisher websites with site-specific HTML parsers) has no tests, meaning any publisher site redesign would silently break the parser with no automated detection. The admin panel, livestream, and interview AI modules similarly lack any test coverage, meaning bugs in these areas are only discovered through manual testing or user reports.

On fidelity, the test environment substitutes several production components. `fakeredis` replaces actual Redis, meaning cache behavior, connection pooling, and Redis-specific edge cases are not exercised. `bcrypt` password hashing uses 4 rounds instead of production's default (typically 12), meaning timing-sensitive code paths behave differently. SSL/TLS is disabled in tests, meaning certificate validation and HTTPS-specific behavior are untested. These substitutions are standard practice for test speed, but they create code paths in tests that diverge from production — a passing test does not guarantee the same code path succeeds in production.

The actionable conclusion was that the next validation step is not more tests but rather deploying to staging with production-equivalent infrastructure: configuring Sentry DSN for real error tracking, running k6 load tests against the staging environment for actual p95 latency numbers, and performing CSP browser smoke tests in DevTools to verify the Content Security Policy header doesn't break frontend functionality.

## Related Concepts

- [[concepts/industrial-maturity-rating]] - Test coverage analysis was part of the 9/10 maturity assessment
- [[concepts/test-production-environment-gap]] - The specific ways test infrastructure diverges from production
- [[concepts/trajectory-security-audit]] - 25 new security tests were part of the 107 total, but security coverage is still partial

## Sources

- [[daily/2026-04-17.md]] - Session (18:41): User asked if 107 green tests prove app quality; honest breakdown given showing ~15-20% endpoint coverage with parser/admin/livestream/interview AI at 0%
