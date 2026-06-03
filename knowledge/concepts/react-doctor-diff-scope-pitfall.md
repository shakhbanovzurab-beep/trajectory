---
title: "react-doctor --diff Scope Pitfall"
aliases: [react-doctor-diff-misleading, dirty-tree-scan, react-doctor-scope]
tags: [frontend, tooling, react-doctor, debugging, ci]
sources:
  - "daily/2026-05-30.md"
created: 2026-06-03
updated: 2026-06-03
---

# react-doctor --diff Scope Pitfall

`react-doctor --diff` mode scans every file in the dirty working tree, not just the files changed by the current task. When the working tree contains unrelated modifications — leftover edits from a previous session, tool-generated artifacts, in-progress refactors — the reported score reflects issues across all of them, masking whether the current task introduced any regressions.

## Key Points

- `react-doctor --diff` evaluates *any* tracked file that differs from HEAD, not just the files the current task edited
- A score drop (e.g., from 100 → 94) can come entirely from pre-existing dirty files unrelated to the task
- Mitigation: before running `--diff` to verify a task, either stash unrelated changes or pass a focused file list
- Alternative: stage only the task's intended files, then run `react-doctor` against the staged subset
- This is a tool-scoping issue, not a correctness issue — the rules being applied are the same; the *set of files* under evaluation is misleading

## Details

On 2026-05-30 a `react-doctor --diff` run reported 94/100 immediately after a multi-feature commit. The natural reading was that the recent changes had introduced lint regressions. In fact the working tree contained roughly 40 modified files unrelated to the task at hand — leftover edits, tool state, and partial refactors carried over from earlier sessions. Most of the warnings driving the score down belonged to those files. The task's own changes were clean.

The lesson is that `--diff` answers the question "what is the score across everything currently dirty?" rather than "did my changes specifically introduce new issues?" When the working tree is clean before a task starts, the two questions converge. When the tree carries pre-existing modifications, they diverge — and the divergence is silent because react-doctor reports a single composite score without per-task attribution.

Two practical workarounds: (1) commit, stash, or revert unrelated changes before running the verification pass, so `--diff` only sees the task's files; (2) run `react-doctor` against an explicit file list scoped to the files actually edited in the task. The second approach is also useful when the task spans multiple commits and you want to verify a specific subset. Neither workaround is needed if the team policy is to keep the working tree clean between tasks, but in practice large refactor sessions (e.g., the multi-day react-doctor cleanup waves on 2026-05-28 and 2026-05-29) leave behind significant working-tree state.

## Related Concepts

- [[concepts/react-doctor-lint-patterns]] — The rules that `--diff` mode evaluates; this pitfall is about *which files* the rules run against, not the rules themselves
- [[concepts/peer-dependency-pruning-hazard]] — Discovered in the same session; both illustrate that automated tool output requires careful interpretation against the actual change scope

## Sources

- [[daily/2026-05-30.md]] — Session (18:16): `react-doctor` run after the feature commit reported 94/100, but the score reflected ~40 unrelated dirty files in the working tree rather than the files actually edited in the task; verification was interrupted before being rerun against a focused file set
