---
title: "Peer Dependency Pruning Hazard"
aliases: [emoji-mart-build-failure, peer-dep-removal, unused-dep-illusion, rollup-emoji-mart]
tags: [frontend, build, dependencies, npm, ci, debugging]
sources:
  - "daily/2026-05-30.md"
created: 2026-06-03
updated: 2026-06-03
---

# Peer Dependency Pruning Hazard

Dependency analyzers that flag a package as "unused" because nothing in the application imports it directly can miss a critical case: the package is required as a **peer dependency** of another installed package. Removing such a package satisfies the analyzer but breaks the production build, because the importing package still resolves the peer at runtime/bundle time. On 2026-05-30 a Trajectory CI deploy failed at `npm run build` with Rollup unable to resolve `emoji-mart`, traced back to commit `f53858c` which had pruned it as unused.

## Key Points

- `emoji-mart` was removed from `package.json` because no application source file directly imported it
- `@emoji-mart/react` (which the app does import) declares `emoji-mart` as a **required peer dependency** — Rollup fails the bundle when it can't resolve the peer
- Symptom: CI passes locally (existing `node_modules` still has the package) but fails on a fresh `npm install` in the Docker build
- Fix: restore `"emoji-mart": "^5.6.0"` to `package.json`; reinstall with `--legacy-peer-deps` to match the Dockerfile's install flag
- The package is also actively used at runtime via `@emoji-mart/react` in Channels, DirectMessages, MeetingRoom, and PollCreateModal — so it is doubly necessary

## Details

The hazard arises from an asymmetry between how dependency analyzers reason and how bundlers resolve modules. A static analyzer typically asks "which packages does application source code import?" It does not traverse the `peerDependencies` field of installed `node_modules` to expand the required set. So a package like `emoji-mart` — which the app never imports directly because it always goes through `@emoji-mart/react`'s public API — looks unused, even though the React wrapper imports `emoji-mart` internally and declares it as a peer. Bundlers (Rollup, webpack, Vite) follow the actual import graph at build time, hit the unresolved peer, and abort.

The lesson generalizes: before removing any seemingly-unused package, grep `node_modules/*/package.json` for `peerDependencies` referencing it. If any installed package lists it as a peer, the removal will break the build the next time `node_modules` is regenerated. In Trajectory's case the failure surfaced only in CI because the local `node_modules` predated the removal — a classic "works on my machine, fails in Docker" pattern. The recovery commit (`1a3630f`) restored the package and the lockfile; reinstalling with `--legacy-peer-deps` was required to mirror the Dockerfile's npm install flag and keep the resolution behavior consistent between dev and CI.

A secondary observation from the same recovery: `backend/.python-doctor/state.json` had been staged as part of the original commit but is a tool-generated artifact that should not be tracked. It was unstaged before the fix commit. Tool state files like this routinely appear in `git status` after running quality tools and are easy to commit accidentally during a bulk "stage all changes" workflow.

## Related Concepts

- [[concepts/react-doctor-lint-patterns]] — Another category of dependency-related lint rules; reinforces that automated tools may flag false positives requiring human judgment
- [[concepts/deployment-env-propagation]] — Same failure-mode shape: code works in one environment, breaks in production because of an environment-specific dependency or config that wasn't carried over
- [[concepts/trajectory-construction-channels-migration]] — Shipped in the same commit (`5edf93b`) whose CI run exposed this build failure

## Sources

- [[daily/2026-05-30.md]] — Session (18:16): Commit `5edf93b` pushed to both remotes; CI deploy failed at frontend `npm run build` with Rollup error on `emoji-mart`; root cause traced to prior commit `f53858c` that pruned it; recovery commit `1a3630f` restored package + lockfile with `--legacy-peer-deps`; also unstaged `backend/.python-doctor/state.json` as a tool artifact
