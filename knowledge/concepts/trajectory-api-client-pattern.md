---
title: "Trajectory API Client Pattern (Plain Fetch, Not Axios)"
aliases: [api-client-pattern, fetch-api-object, employerApi-pattern, sideJobApi-pattern]
tags: [frontend, patterns, typescript, api, fetch]
sources:
  - "daily/2026-05-01.md"
created: 2026-05-01
updated: 2026-05-01
---

# Trajectory API Client Pattern (Plain Fetch, Not Axios)

The Trajectory frontend uses a plain object (`api`) built on native `fetch`, not an Axios instance. New API files must follow the pattern established by `employerApi` — calling `api.request(...)` or equivalent fetch-based helpers — rather than the Axios-style `.get(url).then(r => r.data)` pattern. Mistaking `api` for an Axios instance causes a runtime error: `a.get is not a function`.

## Key Points

- `api` is a plain JavaScript object with a custom wrapper around `fetch` — it does NOT have `.get()`, `.post()`, `.put()`, `.delete()` methods in the Axios sense
- Axios-style usage (`api.get(url).then(r => r.data)`) fails at runtime with `TypeError: a.get is not a function`
- **Reference implementation:** `employerApi.ts` — all new `*Api.ts` files should mirror this pattern
- The error surfaces immediately on any network call, making it easy to diagnose once you know what to look for
- This pattern was re-discovered during side-jobs activation when `sideJobApi.ts` was written with axios-style calls; fixed by rewriting to native fetch wrappers

## Details

The Trajectory frontend abstracts HTTP calls behind a project-specific `api` object defined in a shared utility file. Unlike Axios, which provides an instance with HTTP-method helpers (`.get()`, `.post()`, etc.) that return promises resolving to `{ data, status, headers }`, the Trajectory `api` object uses native `fetch` and returns response data directly (or throws on error). The internal structure of the `api` object is shaped around the project's authentication, base URL, and error handling conventions.

When adding a new API module (e.g., `sideJobApi.ts`), the correct approach is to read an existing, working module (`employerApi.ts`) and replicate its exact call pattern. The common mistake is to write axios-style calls from memory:

```ts
// WRONG — axios style, will throw "api.get is not a function"
const getSideJobs = () => api.get('/side-jobs').then(r => r.data);
```

The correct pattern follows the native fetch wrapper:

```ts
// CORRECT — follows Trajectory's fetch-based api object
const getSideJobs = (): Promise<SideJob[]> =>
  api('/side-jobs', { method: 'GET' });
```

The exact signature depends on how `api` is defined in the project, but the key invariant is: consult an existing working API file first. `employerApi.ts` is the canonical reference for employer-facing features; other domain API files follow the same structure.

This pitfall is particularly likely when:
- A developer familiar with Axios is writing their first Trajectory API file
- An AI assistant generates code from general React/TypeScript patterns rather than project-specific ones
- An API file is written before referencing the existing codebase

The fix is always the same: read `employerApi.ts`, match the call site pattern exactly, and avoid importing axios or assuming method helpers exist on the `api` object.

## Related Concepts

- [[concepts/side-jobs-module]] — The module where this pitfall was encountered during activation
- [[concepts/react-doctor-lint-patterns]] — Project conventions enforced by tooling; the API client pattern is a runtime-enforced convention rather than a lint rule, but breaks as loudly
- [[concepts/trajectory-security-audit]] — Authentication and base URL handling are built into the `api` wrapper, ensuring consistent auth headers without per-call configuration

## Sources

- [[daily/2026-05-01.md]] — Session (15:38): `sideJobApi.ts` written with axios-style `.get(url).then(r => r.data)` calls; failed at runtime with `a.get is not a function`; fixed by rewriting to native fetch pattern matching `employerApi.ts`
