---
title: "Connection: Third-Party JS Self-Hosting and CSP Enforcement"
connects:
  - "concepts/monaco-editor-self-hosting"
  - "concepts/yandex-metrika-csp-loader-pattern"
  - "concepts/trajectory-security-audit"
sources:
  - "daily/2026-04-22.md"
  - "daily/2026-06-14.md"
created: 2026-04-22
updated: 2026-06-14
---

# Connection: Third-Party JS Self-Hosting and CSP Enforcement

## The Connection

The Content Security Policy header added during the 2026-04-16 security audit creates a recurring constraint on every third-party JavaScript integration that follows: if the third party's documented integration pattern is "paste this `<script>`," CSP rejects it. The pattern that emerges across multiple features is the same — move the third-party code onto Trajectory's origin so the policy doesn't have to know about it.

## Key Insight

Security headers like CSP create cascading constraints that surface every time a new third-party JS integration is added. The CSP was designed to protect against XSS by restricting script origins and pinning inline scripts to specific SHA-256 hashes, but the side effect is that pasted vendor snippets — the default integration path documented by Monaco, Yandex.Metrika, and most analytics/widget vendors — fail at runtime. The repeated resolution is to self-host or self-load the vendor code so it satisfies `script-src 'self'` without per-snippet hash management. This consistently produces a better architecture: no runtime dependency on a third-party CDN, no inline-hash drift when the vendor updates their snippet, and CSP stays strict. The CSP constraint reliably drives toward stronger integration patterns even though that wasn't its design intent.

## Evidence

Three independent integrations have landed on the same resolution:

1. **Monaco Editor (2026-04-22)** — Default loader fetches from `cdn.jsdelivr.net`. Adding the CDN to `script-src` would weaken the policy; instead Monaco was bundled and served from the application's own origin. Side benefit: eliminated `loader.js.map` 404 noise.

2. **Yandex.Metrika (2026-06-14)** — Yandex's setup page produces an inline snippet whose SHA-256 hash isn't in the CSP. Pasting it would be blocked at runtime. Instead the initialization code lives in `frontend/public/ym-loader.js` and is loaded as `<script src="/ym-loader.js">`, satisfying `'self'`. Counter ID rotations are a two-line edit inside that file, with no CSP changes needed because `mc.yandex.ru` is already an allowed `script-src`/`img-src`/`connect-src` source for the dynamically-fetched `tag.js`.

3. **CSP origin** — Both resolutions rely on the same `'self'` allowance the audit established. The pattern repeats because the CSP design implicitly assumes that anything important enough to load will be served from the application's origin.

The shared lesson is operational: when a new third-party JS integration arrives, the first design question is "can we serve their loader from `'self'` instead of pasting their inline snippet?" If yes, CSP doesn't have to change. If no — the vendor truly needs runtime code execution from their own domain — only then does CSP need a targeted exception.

## Related Concepts

- [[concepts/monaco-editor-self-hosting]]
- [[concepts/yandex-metrika-csp-loader-pattern]]
- [[concepts/trajectory-security-audit]]
- [[concepts/lms-step-component-architecture]]
