---
title: "Connection: Test Count vs Production Validation"
connects:
  - "concepts/test-coverage-honesty"
  - "concepts/test-production-environment-gap"
  - "concepts/industrial-maturity-rating"
sources:
  - "daily/2026-04-17.md"
created: 2026-04-17
updated: 2026-04-17
---

# Connection: Test Count vs Production Validation

## The Connection

Test coverage breadth (which endpoints are tested) and test environment fidelity (how closely tests match production) are independent failure modes that compound. Even a 100% endpoint coverage rate would not guarantee production correctness if the test environment uses substitute infrastructure. Conversely, a high-fidelity test environment provides no value for untested code paths. Both gaps must be addressed — and for Trajectory at 9/10 maturity, the next step is production-environment validation (staging + observability), not more tests.

## Key Insight

The 2026-04-17 session revealed that the natural instinct — "we have 107 tests, is the app good?" — conflates two distinct signals. Test count measures *developer effort* and *regression safety for covered paths*. Production readiness requires a different signal: observability in a production-equivalent environment. The actionable gap is not "write more tests" but "deploy to staging with Sentry, run k6, verify CSP in a browser." This reframing redirects effort from diminishing-returns test writing (covering parser edge cases with fakeredis) toward high-signal validation (does the app survive real traffic patterns?).

## Evidence

On 2026-04-17, the user asked whether 107 green tests prove the app works. The answer identified two independent gaps: (1) coverage breadth — parser, admin, livestream, and interview AI modules have 0% coverage, representing ~80% of the 531 endpoints; (2) environment fidelity — fakeredis, bcrypt rounds=4, and no-SSL create code paths that diverge from production. These two gaps interact multiplicatively: even the 107 tested scenarios are tested under non-production conditions, and 424+ endpoints have no test coverage at all. The recommended next steps (staging + Sentry DSN + k6 + CSP browser smoke) directly address the fidelity gap by validating in a production-equivalent environment.

## Related Concepts

- [[concepts/test-coverage-honesty]]
- [[concepts/test-production-environment-gap]]
- [[concepts/industrial-maturity-rating]]
