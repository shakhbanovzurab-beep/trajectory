---
title: "Monaco Editor Self-Hosting"
aliases: [monaco-self-hosted, monaco-cdn-migration, monaco-sourcemap-fix]
tags: [frontend, tooling, editor, csp, monaco]
sources:
  - "daily/2026-04-22.md"
created: 2026-04-22
updated: 2026-04-22
---

# Monaco Editor Self-Hosting

Monaco Editor (the VS Code editor component) was migrated from jsdelivr CDN loading to self-hosted bundled files in the Trajectory frontend on 2026-04-22. The CDN approach caused two issues: persistent `loader.js.map` 404 errors from missing sourcemaps, and Content Security Policy violations when CSP headers restricted loading scripts from external CDN origins.

## Key Points

- Monaco via CDN (`cdn.jsdelivr.net`) caused `loader.js.map` 404 errors on every editor load — the CDN-hosted files reference sourcemaps that don't exist at the expected path
- CSP headers (added during the 2026-04-16 security audit) block loading scripts from `cdn.jsdelivr.net` unless explicitly whitelisted — self-hosting eliminates the need for CDN exceptions
- Self-hosting requires stripping `sourceMappingURL` comments from the bundled Monaco files to prevent the browser from requesting non-existent `.map` files
- The migration affected all Monaco-powered components: Python editor, SQL editor, and notebook code cells
- Self-hosted Monaco files are served from the Vite build output, loading from the same origin as the application

## Details

Monaco Editor's standard integration pattern for React applications uses `@monaco-editor/react` with a loader that fetches Monaco's core files from a CDN at runtime. This approach avoids bundling Monaco's substantial JavaScript payload (~2-3MB) into the application bundle, reducing initial build size. However, it introduces two runtime dependencies: network access to the CDN, and compatibility with the application's security headers.

The first issue — `loader.js.map` 404s — is a cosmetic but noisy problem. The CDN-hosted Monaco files contain `//# sourceMappingURL=loader.js.map` comments, but the corresponding `.map` files are not served from the same CDN path. Every page load with a Monaco editor triggers a 404 request visible in the browser's DevTools Network tab. While functionally harmless (sourcemaps are optional), the persistent errors create noise during development and may trigger monitoring alerts in production.

The second issue — CSP violations — is a security concern. The Content Security Policy header added during the Trajectory security audit on 2026-04-16 restricts `script-src` to the application's own origin. Loading Monaco from `cdn.jsdelivr.net` violates this policy unless the CSP explicitly allows the CDN as a script source. Adding a CDN exception weakens the CSP's protective value — every whitelisted domain is a potential injection vector if the CDN is compromised. Self-hosting Monaco eliminates this tradeoff entirely: the editor scripts load from the same origin as the application, inheriting the existing CSP permissions.

The self-hosting process involves configuring `@monaco-editor/react`'s loader to use a local path instead of the CDN, copying Monaco's distribution files into the application's public or build output directory, and stripping `sourceMappingURL` comments from the JavaScript files to prevent the browser from requesting non-existent map files. The stripping step is essential — without it, the 404 errors simply move from the CDN to the local server.

## Related Concepts

- [[concepts/trajectory-security-audit]] - CSP header that motivated the CDN-to-self-hosted migration
- [[concepts/lms-step-component-architecture]] - The LMS step rewrite that required Monaco for Python, SQL, and notebook editors
- [[concepts/browser-python-runner]] - Python step using Monaco as the code editor

## Sources

- [[daily/2026-04-22.md]] - Session (21:35): Monaco self-hosted instead of jsdelivr CDN; eliminates loader.js.map 404 and CSP issues; sourceMappingURL stripping required for bundled files
