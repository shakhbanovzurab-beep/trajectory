---
title: "react-doctor Not Installed — Demo Output Mimics Real Run"
aliases: [react-doctor-demo, react-example-output, react-doctor-share-link, react-doctor-missing-install, fake-react-doctor-score]
tags: [frontend, tooling, react-doctor, debugging, ci]
sources:
  - "daily/2026-06-13.md"
  - "daily/2026-06-14.md"
created: 2026-06-13
updated: 2026-06-14
---

# react-doctor Not Installed — Demo Output Mimics Real Run

`react-doctor` is **not actually installed** in the Trajectory frontend. Running `npx react-doctor` or `react-doctor` from `frontend/` does not error — it prints a generic demo report with a share link tagged `react-example` and a synthetic score. That output looks superficially like a real lint pass and can fool a developer (or an agent) into thinking the codebase was scanned when nothing of the sort happened. For actual frontend validation in this project, use `npx tsc --noEmit` and `npm run lint` instead, and treat any `react-doctor` invocation as a no-op until the tool is genuinely added to `devDependencies`.

## Key Points

- `npx react-doctor` in `frontend/` resolves to a CLI that prints a canned demo report, not a scan of the project — the `react-example` share-link tag is the giveaway
- A "real" install would land `react-doctor` in `frontend/package.json` under `devDependencies` and produce a project-scoped report with file paths from the actual codebase
- This contradicts the older mental model captured in [[concepts/react-doctor-lint-patterns]] and [[concepts/react-doctor-diff-scope-pitfall]] — those articles describe behavior of a real react-doctor on the project, which is not actually in effect here
- CLAUDE.md's "100/100 react-doctor score" requirement is therefore aspirational / historical in this repo state — it cannot be verified locally until the tool is installed
- Workable substitutes for frontend validation right now: `npx tsc --noEmit` for type errors, `npm run lint` for ESLint coverage; note `npm run lint` currently has many pre-existing type errors in unrelated files (MeetingRoom, EmployerCalendar, `import.meta.env` at `Login.tsx:444`)
- Even when restored, `react-doctor.config.json` explicitly excludes `public/**` from analysis — edits to `frontend/public/ym-loader.js` and similar public assets are out of scope regardless of install state; this is relevant when changing third-party loaders like the Yandex Metrika `ym-loader.js`
- **Do not auto-install** `react-doctor` (or any other quality tool) into `devDependencies` without the user's explicit go-ahead — running `npm install --yes react-doctor` is an unrequested change to `package.json` and the lockfile, even when CLAUDE.md says the gate "must" be 100/100; the right move when the tool is absent is to fall back to `tsc --noEmit` + `npm run lint`, report that the doctor gate could not be verified, and let the user decide whether to install

## Details

The trap is that the demo output is deliberately structured to look like a successful tool run — it has a score, a list of categories, and a hosted share link. Without checking `package.json`, it is easy to assume `npx react-doctor` actually did something. The `react-example` token in the share URL is the cheapest tell: a real run would tag the share link with the project's own identifier, not a generic example slug. A more thorough check is `cat frontend/package.json | jq '.devDependencies' | grep react-doctor` — if the package isn't there, `npx` is pulling a public default that ships with a demo mode.

This matters because the project's own guidelines (CLAUDE.md) treat `react-doctor 100/100` as a hard gate after frontend changes. Several prior daily-log entries and concept articles ([[concepts/react-doctor-lint-patterns]], [[concepts/react-doctor-diff-scope-pitfall]]) describe specific rule behaviors and scoring quirks that imply the tool was actually run against the repo at the time those notes were written. As of 2026-06-13 the tool is not installed, so those rules cannot currently be enforced locally. Either the tool was removed at some point (deliberately or as collateral in an unrelated dependency change), or the prior runs were also against demo output and the rule attributions were inferred from prior knowledge of the tool. Either way, the gate is presently unenforceable from the dev workstation.

The practical workaround until the tool is restored: use `npx tsc --noEmit` to catch type regressions and `npm run lint` for ESLint coverage. Both are real, project-scoped checks. The current `npm run lint` baseline already has many pre-existing errors in files unrelated to whatever task is in flight (`MeetingRoom`, `EmployerCalendar`, an `import.meta.env` issue at `Login.tsx:444`), so the relevant signal is "did my change *add* new lint/type errors," not "is the lint clean." For any task that touches the frontend significantly, restoring `react-doctor` to `devDependencies` should be considered a prerequisite to honestly claiming compliance with CLAUDE.md's quality gate.

## Related Concepts

- [[concepts/react-doctor-lint-patterns]] — Catalogs the rules a real react-doctor enforces; useful as reference for what *would* be checked once the tool is installed, but the score/rule attributions in that article cannot be verified locally right now
- [[concepts/react-doctor-diff-scope-pitfall]] — The `--diff` scope behavior described there applies only to a real install; running `npx react-doctor --diff` against the demo CLI produces the same canned output regardless of working-tree state
- [[concepts/tailwind-v4-layer-cascade-pitfall]] — Same session uncovered both this gotcha and the Tailwind cascade pitfall; the CSS fix could not be validated through react-doctor and had to be checked visually + via `tsc --noEmit`

## Sources

- [[daily/2026-06-13.md]] — Session (19:06): While validating the Login modal centering fix, `react-doctor` was invoked and printed a generic demo report with a `react-example` share link rather than a project-scoped scan; concluded the tool is not actually installed in the Trajectory frontend; substituted `tsc --noEmit` and `npm run lint` as practical alternatives, noting that `npm run lint` currently has many pre-existing type errors in unrelated files (MeetingRoom, EmployerCalendar, `import.meta.env` at `Login.tsx:444`)
- [[daily/2026-06-14.md]] — Session (01:06): While swapping the Yandex Metrika counter ID, reconfirmed `npx react-doctor` produces a demo report (`p=react-example`, 47/100, "not installed in this project"); additionally observed that `react-doctor.config.json` explicitly excludes `public/**`, so edits to `frontend/public/ym-loader.js` are outside the tool's analysis area regardless of install state
- [[daily/2026-06-14.md]] — Session (08:54): During SEO content work the assistant verified frontend changes via `tsc` only and explicitly refused to run `npm install --yes react-doctor` — installing a quality tool that the user did not request is an unrequested change to `package.json`/lockfile; this is the correct default even when CLAUDE.md presents the doctor gate as mandatory
