---
title: "Yandex.Metrika ID Swap via External Loader (CSP-Safe Pattern)"
aliases: [ym-loader-pattern, metrika-id-swap, metrika-csp-block, ym-loader-js, metrika-109832116]
tags: [frontend, analytics, csp, security, deployment, yandex-metrika]
sources:
  - "daily/2026-06-14.md"
created: 2026-06-14
updated: 2026-06-14
---

# Yandex.Metrika ID Swap via External Loader (CSP-Safe Pattern)

The Trajectory frontend ships under a strict CSP that whitelists inline scripts by SHA-256 hash. Pasting Yandex.Metrika's standard inline `<script>` snippet — the form Yandex documents on the counter setup page — would be blocked at runtime because its hash is not in the policy. The working pattern is to keep the Metrika initialization in `frontend/public/ym-loader.js` (already allowed as `'self'` in `script-src`) and change the counter ID inside that file. On 2026-06-14 (commit `80c23bb`) the counter was rotated from `107734511` to `109832116` by editing two lines of `ym-loader.js` plus the `?id=` query on the `<noscript>` `<img>` in `frontend/index.html:248`.

## Key Points

- Inline Metrika `<script>` snippets are blocked by Trajectory's CSP because their SHA-256 hash isn't in the policy — every counter setup must go through `public/ym-loader.js`
- Counter ID lives in two places inside `ym-loader.js` (the `ym(ID, 'init', ...)` call and the `id=` query in the `mc.yandex.ru/metrika/tag.js` URL) — both must be updated atomically
- `mc.yandex.ru` is already permitted in CSP's `script-src`, `img-src`, and `connect-src` — rotating the `?id=` value does **not** require CSP changes
- `frontend/index.html` has a `<noscript>` fallback pixel `<img src="https://mc.yandex.ru/watch/107734511">` (around line 248) — the ID there must be updated in lockstep with `ym-loader.js`
- `dist/` is not edited by hand — it rebuilds on deploy from the updated source
- Trajectory is a Vite SPA — by default Metrika only counts the first page view; route-change tracking via `ym(ID, 'hit', url)` on router transitions is a separate, opt-in task that was deliberately deferred

## Details

The CSP that the [security audit](trajectory-security-audit.md) added pins inline-script trust to specific SHA-256 hashes. This is the right security posture — it neutralizes XSS by refusing to execute arbitrary inline JS even if an attacker manages to inject a `<script>` into the DOM — but it also rejects every legitimately-pasted inline snippet from third-party setup guides. Yandex.Metrika's setup page produces an inline snippet by default; that snippet's hash isn't in the CSP and pasting it would silently fail in the browser console with a CSP violation. The workaround that the project adopted (predating this session) is to hoist the same initialization code into `frontend/public/ym-loader.js` and load it via `<script src="/ym-loader.js">`. That source is on the same origin (`'self'`), so it satisfies the policy without per-snippet hash management.

The practical consequence for rotating Metrika IDs is that the change is a two-line edit in one file (the ID appears twice in `ym-loader.js` — once in `ym(ID, ...)` and once in the `mc.yandex.ru/metrika/tag.js?id=ID` URL) plus a one-line edit in `frontend/index.html` for the `<noscript>` fallback pixel. No CSP edits, no Vite config changes, no new dependencies. The change to `dist/` happens automatically on the next prod build because Trajectory's CI/CD runs `docker compose build --pull` on every deploy and Vite picks up the updated source. Touching `dist/` by hand would be redundant and would create churn against the next build.

The session also surfaced a known limitation: on a Vite SPA, Metrika installed via this pattern only counts the initial document load. Internal route changes (React Router transitions) don't fire a page-view event by default. The fix is `ym(109832116, 'hit', window.location.href)` from a router subscriber, which is a small but separate change that wasn't part of the ID rotation. Recording it here so future Metrika work doesn't have to rediscover the gap. A separate diagnostic note from the same session: `npx react-doctor` in this project runs the [demo mode](react-doctor-not-installed-demo.md) because the tool isn't actually installed, so any score it reports for changes to `public/ym-loader.js` is meaningless — and irrelevant anyway because `react-doctor.config.json` explicitly excludes `public/**`.

## Related Concepts

- [[concepts/trajectory-security-audit]] — The CSP that this loader pattern works around; same audit added the hash-pinned inline script policy that blocks Yandex's default snippet
- [[concepts/monaco-editor-self-hosting]] — Sibling case of the same constraint: CSP forced Monaco to be self-hosted rather than loaded from jsdelivr; here CSP forces Metrika to be self-loaded rather than inline-pasted; both are «move third-party JS onto our origin so the policy doesn't have to know about it»
- [[connections/self-hosting-and-csp]] — The general pattern; this article extends it to analytics counters
- [[concepts/react-doctor-not-installed-demo]] — Why react-doctor output for this change is not a real validation signal

## Sources

- [[daily/2026-06-14.md]] — Session (01:06): Counter ID rotated from `107734511` to `109832116`; edits limited to `frontend/public/ym-loader.js` (two lines: init call and `tag.js?id=`) and `frontend/index.html:248` (`<noscript>` pixel `id=`); CSP unchanged because `mc.yandex.ru` was already in `script-src`/`img-src`/`connect-src`; inline-snippet approach rejected because hash is not in CSP allowlist; `dist/` not touched (rebuilds on deploy); commit `80c23bb` to both `origin` and `gitlab`; SPA route-change tracking left as separate opt-in task
