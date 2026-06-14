---
title: "URL Param Validation via valid*/safe* Allowlist Helper"
aliases: [validateRole-pattern, allowlist-url-param, valid-prefix-helper, safe-prefix-helper, lint-recognized-validator-name]
tags: [frontend, security, react, react-doctor, patterns, url, validation]
sources:
  - "daily/2026-06-14.md"
created: 2026-06-14
updated: 2026-06-14
---

# URL Param Validation via valid*/safe* Allowlist Helper

When a React component reads a user-controlled URL query parameter and uses it to drive behavior (e.g., `?role=employer` switching which onboarding flow is rendered), `react-doctor`'s URL-derived-data rule flags the raw read. The lint-compliant fix is to wrap the read in a helper named with the `valid*` or `safe*` prefix that gates the value through an explicit allowlist — `validateRole()`, `safeUrl()`, `validateLocale()`. The naming is part of the contract: the doctor's zen rules recognize those prefixes as **legitimate validation**, so the rule is satisfied without a suppression directive. The pattern is also a real security improvement, not a cosmetic rename — the allowlist is what stops an attacker from supplying an unexpected `role` value to flip the UI into a state it isn't authorized for.

## Key Points

- The fix shape: a small helper `validateRole(raw: string | null): 'student' | 'employer' | null` that returns `null` for any value outside the allowlist; the component renders the default flow when the result is `null`
- The naming matters — `react-doctor`'s zen rules treat `valid*`/`safe*` prefixed helpers as validation; the same code under a generic name (`getRole`, `parseRole`) would still trigger the rule
- This is the structural counterpart to suppression: CLAUDE.md forbids complexity/zen suppressions, so the fix has to be a real refactor, and "real" here means a function whose body is an actual allowlist check
- Generalizes to any URL-derived value that drives a decision: role, locale, redirect target, theme, view mode — write the allowlist explicitly, name the helper with `valid*`/`safe*`, lint and security both pass
- Sibling pattern: `safeRedirect()` and the `^https?://` scheme allowlist for `href` ([[concepts/react-href-xss-validation]]) — same shape, different boundary

## Details

The lint rule exists because raw URL params are an attacker-controlled string with no inherent constraints. A naive `const role = searchParams.get('role')` followed by `if (role === 'employer') ...` will silently accept any value: `?role=admin`, `?role=undefined`, `?role=<script>...`. Even if no current branch matches a malicious value, the variable carries that value through component state and into the next render, where a future code change might handle it. The rule is therefore a structural check — anything that flows from `searchParams.get` into program logic must pass through a validation gate first. The doctor's recognition of `valid*`/`safe*` prefixed function names is the pragmatic way to enforce this without a complex static analysis: if the developer wrote a function and named it `validateRole`, the doctor trusts the contract that the function does what its name says.

The Login.tsx change on 2026-06-14 is the canonical example. The component already accepted a `?role=...` URL param to pre-select the employer vs. student flow. Wrapping the read in `validateRole()` — which returns the value only if it's in the `['student', 'employer']` allowlist, otherwise `null` — both satisfies the lint rule and tightens the actual contract. The `/security-review` pass on the same commit returned no HIGH/MEDIUM findings and specifically noted the allowlist as security-positive. Critically, this was not a workaround: a suppression directive (`// eslint-disable-next-line` or equivalent) would have been forbidden by CLAUDE.md's no-suppression rule and would have left the underlying vulnerability in place. Writing the helper was both the only allowed path and the right path.

The pattern scales without modification. Any URL-derived input — query param, hash fragment, path segment from React Router — that affects rendering or navigation should have a `valid*`/`safe*` helper between the raw read and the use site. The helper body is usually trivial (`return allowlist.includes(raw) ? raw : null`), so the cost is small and the benefit is the elimination of an entire class of bugs where future contributors add a new branch that accepts a value the URL parser never should have surfaced.

## Related Concepts

- [[concepts/react-href-xss-validation]] — Same structural pattern at a different boundary: `^https?://` allowlist for user-controlled `href` values prevents `javascript:` URL injection; both rely on naming + allowlist to satisfy lint and harden the contract
- [[concepts/react-doctor-lint-patterns]] — The broader catalog of `react-doctor` rules and their lint-compliant fixes; this is one specific rule's resolution pattern
- [[concepts/python-doctor-cc-helper-extraction]] — The Python-side analog of "the only allowed fix is a real refactor, not a suppression"; both stacks share CLAUDE.md's no-suppression rule and both resolve by extracting a named helper
- [[concepts/current-user-idor-safe-endpoint]] — Backend analog of "make the unsafe code path syntactically unreachable"; together with the frontend allowlist they cover both sides of the request boundary
