---
title: "React href XSS — Scheme Allowlisting for User-Controlled URLs"
aliases: [href-xss, react-url-sanitization, javascript-url-injection, anchor-scheme-allowlist]
tags: [security, react, frontend, xss, input-validation]
sources:
  - "daily/2026-05-31.md"
created: 2026-06-03
updated: 2026-06-03
---

# React href XSS — Scheme Allowlisting for User-Controlled URLs

React automatically escapes text content rendered between JSX tags, but it does **not** sanitize the `href` attribute on `<a>` elements. When a user-controlled URL (e.g., a candidate's `github`/`linkedin` field on their profile) is rendered as `<a href={value}>`, an attacker who sets the value to `javascript:alert(1)` triggers script execution on click. The mitigation is explicit scheme allowlisting at the render boundary — only `http://` or `https://` URLs become anchors; everything else is dropped.

## Key Points

- React's auto-escaping protects text nodes (`{value}` between tags) but does NOT validate URL schemes in attributes
- Standard pattern: `const safeUrl = (u) => /^https?:\/\//i.test(u ?? '') ? u : undefined` — render `<a href={safeUrl(value)}>` and either omit the anchor or render plain text when undefined
- The vulnerability class is **stored XSS** when the malicious URL is persisted to the database (e.g., on a profile) and rendered to other users
- This is distinct from the SSRF URL whitelist from the security audit — SSRF restricts what the *server* can fetch; href validation restricts what the *browser* can navigate to
- Discovered on 2026-05-31 in `EmployerCandidates.tsx` where candidate-controlled `github`/`linkedin` fields were rendered as anchors without scheme validation; fixed before the commit shipped

## Details

The intuition that "React is safe by default" applies to text content — `<div>{userInput}</div>` is safe because React escapes the value. The intuition breaks down for URL attributes because the browser's URL parser, not the HTML escaper, decides what an `href` value does. A string like `javascript:alert(document.cookie)` is a perfectly valid URL according to the browser; React has no reason to reject it. When the user clicks the anchor, the browser executes the JavaScript URI in the current page's origin, giving the attacker access to cookies, DOM, and authenticated session.

The fix is a one-line validator applied at every render site that produces an `href` from user input. The allowlist contains `http:` and `https:` (and possibly `mailto:` / `tel:` if those are intended). All other schemes — including `javascript:`, `data:`, `vbscript:`, and `file:` — are blocked. The validator returns `undefined` for blocked URLs, and the JSX renders either no anchor (when used as `href={safe}` with conditional rendering) or plain text. The same principle applied to the existing `formatHrContactUrl` and `safeRedirect` utilities introduced during the [[concepts/trajectory-security-audit]] — both block `javascript:` URIs at boundaries where user input becomes a navigation target.

The vulnerability was self-introduced in the same session that shipped the [[concepts/employer-platform-three-features]] employer features and caught during a security review pass before the commit. The user invoked "Принято" to commit, but the response was to refuse the commit until the XSS was patched — shipping a known vulnerability even on explicit user command was rejected as the wrong default. After the fix landed, the commit proceeded normally. The general rule that emerged: a security finding raised inside the same session that introduced it should be treated as blocking, not as a follow-up ticket, because the patch is cheap while the fix is in working memory.

## Related Concepts

- [[concepts/trajectory-security-audit]] — The original audit added `safeRedirect()` and `formatHrContactUrl` for similar URL-injection vectors at payment redirect and HR contact boundaries; this finding extends the same pattern to candidate profile fields
- [[concepts/employer-platform-three-features]] — The shipping context where the XSS was introduced and patched in the same session
- [[concepts/current-user-idor-safe-endpoint]] — Another structural prevention pattern: both rely on validation at the data-flow boundary rather than runtime checks scattered through handlers

## Sources

- [[daily/2026-05-31.md]] — Session (14:07): Stored XSS (medium) in `EmployerCandidates.tsx` via unvalidated `href` on candidate-controlled `github`/`linkedin`; fixed with `^https?://` scheme allowlist; commit blocked until patch applied despite "Принято" command
