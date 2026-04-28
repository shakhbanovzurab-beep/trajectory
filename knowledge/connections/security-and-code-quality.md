---
title: "Connection: Security Fixes and Code Quality Scores"
connects:
  - "concepts/trajectory-security-audit"
  - "concepts/react-doctor-lint-patterns"
  - "concepts/sql-like-injection-prevention"
  - "concepts/sandbox-hardening"
sources:
  - "daily/2026-04-16.md"
created: 2026-04-16
updated: 2026-04-16
---

# Connection: Security Fixes and Code Quality Scores

## The Connection

The 2026-04-16 security audit fixed 28 vulnerabilities across the Trajectory backend and frontend while maintaining both python-doctor and react-doctor 100/100 scores throughout. Security hardening and code quality enforcement are typically seen as independent concerns, but in practice the code quality constraints shaped how the security fixes were implemented.

## Key Insight

Maintaining 100/100 doctor scores during a security audit forces fixes to be clean, modular, and non-hacky. The `escape_like()` helper was extracted as a focused utility function rather than inlined at each call site — satisfying both the security goal (consistent escaping across 30+ call sites) and the code quality goal (no function exceeding 75 lines, no dense code). The sandbox hardening used `resource.setrlimit` and AST analysis as clean, composable layers rather than ad-hoc string filtering — satisfying both security (defense in depth) and zen rules (low complexity, clear structure). The rate limiting via `slowapi` used FastAPI's decorator pattern rather than manual middleware — fitting naturally into the existing code style.

The constraint also prevented shortcuts. A `# noqa: S110` bandit suppression was insufficient for python-doctor's exception category — the fix required actually logging errors instead of silently passing. This is a case where the code quality tool forced a genuinely better security outcome: silent exception swallowing hides security-relevant errors.

## Evidence

All 28 fixes were committed with python-doctor 100/100 and react-doctor 100/100. Key examples: `escape_like()` extracted as a helper (satisfies both zen max-75-lines and consistent security application), sandbox AST walker implemented as a clean tree traversal (satisfies complexity limits), `safeRedirect()` and `formatHrContactUrl` extracted as focused utilities (satisfies single-responsibility), rate limiting decorators added without increasing function complexity scores.

## Related Concepts

- [[concepts/trajectory-security-audit]]
- [[concepts/react-doctor-lint-patterns]]
- [[concepts/sql-like-injection-prevention]]
- [[concepts/sandbox-hardening]]
