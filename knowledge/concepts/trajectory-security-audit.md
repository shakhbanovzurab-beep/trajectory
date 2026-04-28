---
title: "Trajectory Security Audit (April 2026)"
aliases: [security-audit, 28-vulnerability-fix, security-hardening]
tags: [security, backend, frontend, audit, architecture]
sources:
  - "daily/2026-04-16.md"
  - "daily/2026-04-17.md"
created: 2026-04-16
updated: 2026-04-17
---

# Trajectory Security Audit (April 2026)

A comprehensive security audit of the Trajectory backend (FastAPI) and frontend (React) conducted on 2026-04-16 identified 28 vulnerabilities across severity levels: 2 critical, 8 high, 12 medium, and 6 low. All 28 were fixed in a single session while maintaining both python-doctor and react-doctor 100/100 scores.

## Key Points

- 28 vulnerabilities fixed in one session spanning backend (FastAPI/Python) and frontend (React/TypeScript)
- Critical fixes: hardcoded secrets replaced with env vars that fail-fast at startup; webhook signature bypass (`tbank_test_mode`) removed
- High fixes: rate limiting via slowapi, WebSocket auth redesign, JWT expiry reduced from 30 to 7 days, `python-jose` → `PyJWT` migration
- Medium fixes: SSRF protection (URL whitelist + IP validation), SQL injection prevention (`escape_like()` for 30+ `ilike` calls), CSP meta-tag, CORS tightening, `datetime.utcnow()` → `datetime.now(timezone.utc)`
- Low fixes: email enumeration prevention (generic registration response), OpenAPI docs disabled in production, PII removed from localStorage, API keys moved to env vars

## Details

The audit followed a systematic severity-based approach, addressing critical vulnerabilities first and working down. The two critical issues were both in `config.py`: hardcoded secret values (JWT secret, other credentials) that would be used as defaults if environment variables were not set. The fix replaced defaults with empty strings and added a `RuntimeError` at application startup if the JWT secret is not configured — a fail-fast pattern that prevents silent fallback to weak defaults in production.

The high-severity fixes addressed several categories. Rate limiting was added via the `slowapi` library with endpoint-specific limits (login 5/min, register 3/min, verify 5/min, resend 3/min, forgot-password 3/10min). WebSocket authentication was redesigned from URL query parameters to a subprotocol-based approach, preventing token leakage in server logs and browser history. JWT token expiry was reduced from 30 days to 7 days to limit the window of token compromise. The `python-jose` library was replaced with `PyJWT` — a drop-in replacement with compatible `encode`/`decode` API but actively maintained.

Medium-severity fixes spanned input validation, output encoding, and configuration hardening. SSRF protection added URL domain whitelisting for video embeds (YouTube, Vimeo, RuTube, VK) and IP address validation via Python's `ipaddress` module for geo endpoints. SQL injection prevention involved creating an `escape_like()` helper function and applying it to all 30+ `ilike` calls across 14 backend files. A Content Security Policy meta-tag was added to `index.html`. CORS configuration was tightened from wildcard methods/headers to specific allowed values, with localhost origins only enabled when `LOG_LEVEL=DEBUG`. All `datetime.utcnow()` calls were replaced with `datetime.now(timezone.utc)` to avoid the deprecated API.

Low-severity fixes included changing the registration endpoint to return a generic "check your email" response regardless of whether the email exists (preventing email enumeration), disabling OpenAPI/Swagger docs in production, removing email from the localStorage persist whitelist, and moving frontend API keys (Yandex Maps, Telegram bot ID) to environment variables via `VITE_` prefixed vars. The `safeRedirect()` utility was added to validate payment redirect URLs against allowed domains, and `formatHrContactUrl` was hardened to block `javascript:` URIs.

A notable lesson: `# noqa: S110` (bandit's inline suppression for bare `except: pass`) does not silence python-doctor's exception category — the actual fix requires adding logging instead of using `pass` in exception handlers. The `python-jose` → `PyJWT` migration was smooth because PyJWT v2.x has the same encode/decode API. The transitive npm vulnerability via `vite-plugin-pwa → workbox-build → serialize-javascript` was assessed as not directly exploitable and left unpatched to avoid breaking changes from `--force` installs — it was resolved via `overrides` in `package.json`.

## Post-Audit Status (2026-04-17)

The 9/10 quality push on 2026-04-17 shipped additional security items building on this audit: CSP header (added but **not yet browser-verified** — needs manual staging smoke test in DevTools console), SSRF URL validator, WebSocket handshake rate-limit, gitleaks pre-commit hook, and 25 new security-focused tests. The CSP verification gap is significant because CSP enforcement interacts with browser security context and inline scripts/styles that cannot be validated without a real browser environment.

## Related Concepts

- [[concepts/sandbox-hardening]] - Resource limits and AST-level blocking as part of the security hardening
- [[concepts/websocket-auth-patterns]] - WebSocket token passing redesigned from URL params to first-message
- [[concepts/sql-like-injection-prevention]] - The escape_like() helper applied across 14 files
- [[concepts/industrial-maturity-rating]] - The security audit was a major component of the 4/10 → 9/10 maturity sprint
- [[concepts/test-coverage-honesty]] - 25 security tests added but overall coverage remains ~15-20%

## Sources

- [[daily/2026-04-16.md]] - Session (21:13): Full security audit identified 28 vulnerabilities (2 critical, 8 high, 12 medium, 6 low); all fixed in a single session with both doctor scores maintained at 100/100
- [[daily/2026-04-17.md]] - Session (18:41): Additional security items shipped (CSP, SSRF, WS rate-limit, gitleaks, 25 tests); CSP noted as needing browser verification on staging
