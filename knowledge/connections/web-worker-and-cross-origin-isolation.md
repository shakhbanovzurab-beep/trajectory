---
title: "Connection: Web Worker Interrupt and Cross-Origin Isolation"
connects:
  - "concepts/pyodide-web-worker-architecture"
  - "concepts/trajectory-security-audit"
sources:
  - "daily/2026-04-23.md"
created: 2026-04-23
updated: 2026-04-23
---

# Connection: Web Worker Interrupt and Cross-Origin Isolation

## The Connection

The Pyodide Web Worker's preferred interrupt mechanism (SharedArrayBuffer) requires Cross-Origin Isolation headers (COOP/COEP), which interact with the same CSP and security header infrastructure hardened during the 2026-04-16 security audit. Adding COOP/COEP headers to enable SharedArrayBuffer may affect how external resources (images, scripts, iframes) are loaded, creating a potential conflict with existing functionality.

## Key Insight

Security headers create a web of dependencies across features. The CSP header added during the security audit already forced Monaco to self-host (see [[connections/self-hosting-and-csp]]). Now, the Cross-Origin Isolation headers needed for SharedArrayBuffer introduce another constraint: all cross-origin resources must opt in via `Cross-Origin-Resource-Policy: cross-origin` or be loaded via `<iframe>` with specific attributes. This means enabling the clean interrupt path for Pyodide may require auditing all external resource loads (S3 presigned URLs, CDN assets, embedded maps) for COEP compatibility. The fallback (terminate+respawn) avoids this complexity at the cost of a worse user experience (Pyodide must re-download after each interrupt).

## Evidence

On 2026-04-16, the security audit added CSP headers. On 2026-04-22, CSP forced Monaco self-hosting. On 2026-04-23, the Web Worker architecture added SharedArrayBuffer as the preferred interrupt mechanism but noted the COOP/COEP requirement with an explicit fallback. The pattern is consistent: each security header addition creates downstream constraints on new features.

## Related Concepts

- [[concepts/pyodide-web-worker-architecture]]
- [[concepts/trajectory-security-audit]]
- [[connections/self-hosting-and-csp]]
