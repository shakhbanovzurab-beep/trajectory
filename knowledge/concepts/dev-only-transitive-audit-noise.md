---
title: "Dev-Only Transitive npm-audit Noise — Vite/esbuild Deferral"
aliases: [vite-8-deferral, transitive-esbuild-audit, dev-dep-cve-scope, npm-audit-dev-only, react-doctor-ignores-dev-audit]
tags: [frontend, dependencies, security, npm-audit, vite, esbuild, decisions]
sources:
  - "daily/2026-06-14.md"
created: 2026-06-14
updated: 2026-06-14
---

# Dev-Only Transitive npm-audit Noise — Vite/esbuild Deferral

`npm audit` reports transitive advisories against `esbuild` pulled in via `vite`. Closing them would require a major-version bump of `vite` (7 → 8), which is a breaking change for the build pipeline. The advisories themselves are **dev-only**: `esbuild` runs at build time on the developer / CI machine, never in the shipped artifact, and never on a production server. `react-doctor`'s scoring does not penalize dev-dependency audit findings. The correct decision is therefore to defer the major bump rather than treat the audit noise as a blocker, and to document the deferral so future contributors (or future agents looking at `npm audit` output) know the noise is known-and-accepted scope.

## Key Points

- The advisory chain: `vite → esbuild → <CVE>`; `esbuild` is dev-only, runs at build time, doesn't ship in the production bundle
- The fix path would be `vite` 7 → 8 — a major version bump with documented breaking changes for plugins and config shape; high risk for low (build-time only) reward
- `react-doctor` 100/100 is achievable with the advisories present — its score does not include `npm audit` output for `devDependencies`
- The decision rule: separate **runtime** dependency advisories (which affect shipped code and warrant urgent fixes) from **dev / build-time** advisories (which warrant scheduled major-version planning, not emergency upgrades)
- Document the deferred upgrade explicitly so it doesn't get re-asked every time someone runs `npm audit`; the noise is known, the timing is intentional

## Details

The trap that this decision avoids is the assumption that "any CVE in `npm audit` output is a blocker." That posture is correct for runtime dependencies — a vulnerability in `react`, `axios`, `lodash`, or any package that ends up in the production bundle directly affects shipped behavior and end users. It is the wrong posture for build-time dependencies whose code never executes outside the developer's machine. `esbuild` falls firmly in the second category: it is the compiler `vite` uses to transform `.tsx` files into JavaScript during `npm run build`, and the output of that compilation is what ships. The compiler itself is not present in the bundle. A vulnerability that requires an attacker to feed crafted input to `esbuild` is only exploitable if an attacker can somehow get their code into the build pipeline — at which point they already have full control of what ships and the `esbuild` CVE is the least of the problems.

The reason the deferral is worth recording is that `npm audit` does not distinguish between these cases in its output. Every advisory is a numbered finding in the same list, and the natural reading is "I should fix all of them." A future agent or contributor running `npm audit` on the Trajectory frontend will see the esbuild advisories, will be tempted to "fix them" by bumping `vite`, and will hit the breaking changes — at which point the breakage is a real production risk introduced to chase a non-real production vulnerability. Capturing the decision here closes that loop: when the advisories show up, the correct action is to verify the chain is still `vite → esbuild → CVE` and that `esbuild` is still build-time only, then move on. The major bump is on the roadmap for a planned upgrade window, not for a security response.

The same principle applies to other dev-only chains the project picks up (`@types/*`, lint plugins, test runners). The discriminator is always: "does this package's code execute in production on user-facing infrastructure?" If no, the advisory is build-time scope and warrants planning, not emergency action. If yes, it's runtime scope and warrants urgent triage.

## Related Concepts

- [[concepts/peer-dependency-pruning-hazard]] — Adjacent dependency-graph reasoning: there a *runtime* peer was wrongly pruned because the analyzer thought it was unused; here a *build-time* transitive is wrongly treated as urgent because the auditor doesn't distinguish scope; in both cases, the fix is to look at how the package actually flows through to production before acting
- [[concepts/trajectory-security-audit]] — The audit established the principle of fail-fast on runtime secrets and runtime input validation; this article extends the implicit corollary that scope matters — not every advisory is a runtime concern
- [[concepts/react-doctor-not-installed-demo]] — `react-doctor` substitutes for this project's quality gate; like `npm audit`, it can produce output that looks like a score but isn't a real signal (here: audit findings that aren't real risk; there: a demo report that isn't a real scan)
