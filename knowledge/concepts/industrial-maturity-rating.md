---
title: "Industrial Maturity Rating Scale"
aliases: [maturity-rating, quality-score, 9-out-of-10]
tags: [architecture, quality, planning, project-management]
sources:
  - "daily/2026-04-17.md"
created: 2026-04-17
updated: 2026-04-17
---

# Industrial Maturity Rating Scale

A 1-10 scale for assessing Trajectory's industrial maturity was used during a quality sprint on 2026-04-17. The project was pushed from approximately 4/10 to 9/10 across 10 commits. A key finding was that 9/10 represents a practical ceiling for a project of Trajectory's scale — 10/10 requires Stripe-level infrastructure (formal verification, multi-region deployment, SOC2 compliance) that demands 6-12 months of dedicated platform team work.

## Key Points

- 9/10 was achieved via: test suite (107+ tests), CI/CD (3 workflows), security hardening (28 fixes), observability (Sentry, structured logging), backup scripts, runbooks, CSP, rate limiting, gitleaks pre-commit
- 10/10 would require: formal verification, multi-region deployment, SOC2 compliance, and full-time platform engineering — not ROI-positive for Trajectory's project scale
- The jump from 4/10 to 9/10 was accomplished in a single sprint (10 commits), demonstrating that most industrial maturity gains come from well-known practices applied systematically
- The decision to stop at 9/10 was explicit and justified — not a compromise but a recognition that the marginal cost of 10/10 exceeds its value for the project
- Remaining gaps at 9/10: Alembic migration baseline deferred (1-2 days), Sentry DSN not configured in prod, k6 baseline not run, CSP not browser-verified

## Details

The maturity rating was applied informally during a conversation about project quality targets. The user initially asked to reach 10/10, prompting an honest assessment of what that would entail. The distinction between 9/10 and 10/10 is qualitative: 9/10 represents "production-ready with comprehensive safety nets" — the application has authentication, authorization, input validation, rate limiting, security headers, automated tests, CI/CD, observability hooks, backup procedures, and operational runbooks. 10/10 represents "enterprise-grade platform" — the application has formal proofs of correctness, geographic redundancy, compliance certifications, and dedicated reliability engineering.

The sprint that achieved 9/10 was structured in 5 phases: (1) test skeleton and JWT refresh, (2) Playwright E2E tests, (3) multi-tenancy and contract testing, (4) resilience tests and load testing scripts, (5) security hardening. Each phase was shipped as one or more commits with verification at each step. The final 9/10 push specifically added a Content Security Policy header, SSRF URL validation, WebSocket handshake rate limiting, gitleaks as a pre-commit hook, an N+1 query fix using `selectinload` on `get_user_orders`, and 25 new security-focused tests. The README was rewritten comprehensively (+641/-327 lines) to document all new infrastructure.

The 9/10 ceiling is not permanent — it reflects the current project scale and team size. If Trajectory grows to require multi-tenant SLA guarantees or handles financial data subject to regulatory audit, the ROI calculation for 10/10 infrastructure changes. The decision should be revisited when external requirements change, not on an arbitrary timeline.

## Related Concepts

- [[concepts/trajectory-security-audit]] - The 28-vulnerability fix was a major component of the 4/10 → 9/10 sprint
- [[concepts/test-coverage-honesty]] - Understanding what 107 tests actually prove was part of the 9/10 assessment
- [[concepts/n-plus-one-query-systematic-debt]] - The selectinload fix shipped as part of the 9/10 push
- [[concepts/test-production-environment-gap]] - Test environment divergence is one of the remaining gaps at 9/10

## Sources

- [[daily/2026-04-17.md]] - Session (18:41): User asked to push to 10/10; honest pushback given that 10/10 is Stripe-level; 9/10 accepted as practical ceiling
