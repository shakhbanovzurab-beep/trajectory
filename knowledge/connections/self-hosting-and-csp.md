---
title: "Connection: Monaco Self-Hosting and CSP Enforcement"
connects:
  - "concepts/monaco-editor-self-hosting"
  - "concepts/trajectory-security-audit"
sources:
  - "daily/2026-04-22.md"
created: 2026-04-22
updated: 2026-04-22
---

# Connection: Monaco Self-Hosting and CSP Enforcement

## The Connection

The Content Security Policy header added during the 2026-04-16 security audit created a downstream constraint on the LMS step components built on 2026-04-22. Monaco Editor's default CDN loading pattern violates the `script-src` directive, forcing a migration to self-hosted Monaco files. The security fix in one module directly drove an architectural decision in another.

## Key Insight

Security headers like CSP create cascading constraints that surface when new features are added. The CSP was designed to protect against XSS by restricting script origins, but its effect extends beyond security — it also restricts legitimate third-party script loading patterns. When the LMS step components introduced Monaco Editor (for Python, SQL, and notebook steps), the CDN loading approach conflicted with the existing CSP. The resolution — self-hosting Monaco — actually improved the architecture: it eliminates the CDN as a runtime dependency, removes sourcemap 404 noise, and tightens the security posture by keeping the CSP strict. This is a case where a security constraint led to a better engineering outcome.

## Evidence

The 2026-04-16 security audit added a CSP meta-tag to `index.html` as one of 28 vulnerability fixes. On 2026-04-22, the LMS step rewrite needed Monaco Editor for three step types (python, sql, notebook). The default `@monaco-editor/react` loader fetches scripts from `cdn.jsdelivr.net`, which would require adding the CDN to the CSP's `script-src` whitelist — weakening the security improvement. Instead, Monaco was self-hosted, keeping the CSP strict and simultaneously fixing the pre-existing `loader.js.map` 404 issue. The CSP constraint was the deciding factor: without it, the CDN approach would have been the path of least resistance.

## Related Concepts

- [[concepts/monaco-editor-self-hosting]]
- [[concepts/trajectory-security-audit]]
- [[concepts/lms-step-component-architecture]]
