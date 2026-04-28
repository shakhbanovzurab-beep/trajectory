---
title: "LMS Step Component Architecture"
aliases: [lms-steps, course-step-types, learning-step-components, praktikum-quality]
tags: [lms, frontend, architecture, components, education]
sources:
  - "daily/2026-04-22.md"
  - "daily/2026-04-23.md"
  - "daily/2026-04-24.md"
created: 2026-04-22
updated: 2026-04-24
---

# LMS Step Component Architecture

The Trajectory LMS (Learning Management System) underwent a complete rewrite of all course step components on 2026-04-22, targeting Praktikum-level visual quality. The previous step components (ReadingStep, CodeTaskStep, sql_task) were replaced from scratch with 6 distinct step types: block, table, quiz, python, sql, and notebook. Each type has its own dedicated component in `frontend/src/components/learn/`.

## Key Points

- Complete rewrite of all step components — not incremental fixes to existing code
- 6 step types: **block** (rich text/reading), **table** (data display), **quiz** (4 modes), **python** (code execution with graphs), **sql** (with schema autocomplete), **notebook** (Jupyter clone)
- Old components deleted: `ReadingStep.tsx`, `CodeTaskStep.tsx`; new components: `BlockStep.tsx`, `TableStep.tsx`, `QuizStep.tsx`, `PythonStep.tsx`, `SqlStep.tsx`, `NotebookStep.tsx`
- User rejected the initial demo page visual entirely, requiring ground-up redesign for each type
- Demo/tools page added at `frontend/src/pages/learn/Tools.tsx` to showcase all step types

## Details

The LMS step architecture follows a composition model where each course lesson consists of an ordered sequence of steps, each with a `type` field that determines which component renders it. The step types were chosen to cover the full range of educational content: passive reading (block), structured data (table), knowledge verification (quiz in 4 modes — see [[concepts/lms-quiz-modes]]), hands-on coding (python with graph output — see [[concepts/browser-python-runner]]), database practice (sql with autocomplete), and interactive exploration (notebook as a Jupyter visual clone).

The rewrite was triggered by the user's complete rejection of the initial visual implementation ("мне не нравится ни один из них по визуалу!!!"), with a mandate to match the quality level of Yandex Praktikum's learning interface. This led to a ground-up redesign rather than iterative CSS fixes. The decision reflects a pattern seen elsewhere in the Trajectory project — when visual quality is a hard requirement, incremental polishing often costs more than a clean rewrite with correct foundations.

Supporting infrastructure changes accompanied the step component rewrite: Monaco editor was moved from CDN to self-hosted (see [[concepts/monaco-editor-self-hosting]]), the sidebar was reordered to place "Обучение" immediately after "Ассистент" to increase course visibility, and the bookmark icon was changed from hardcoded `bg-[#1a1a1c]` to theme-aware `bg-card text-foreground`. New shared components were extracted into `frontend/src/components/learn/shared/`, with quiz-specific subcomponents in `frontend/src/components/learn/quiz/` and notebook subcomponents in `frontend/src/components/learn/notebook/`.

The session hit a rate limit mid-implementation, leaving several verification items pending: confirming all step types render correctly after deploy, testing SQL autocomplete with schema introspection end-to-end, verifying cleanup of old step components, and testing all 4 quiz modes with per-option explanations. Recharts width(-1) height(-1) warnings remain unaddressed (a container sizing issue).

## Layout Width Constraints (2026-04-23)

The course page now applies differentiated max-width constraints: `max-w-[1200px]` for notebook/python/sql/table steps (wider for code and data), and 720px for reading/quiz steps (narrower for optimal line length and readability). This dual-width approach was added during the notebook platform feature sprint.

## Git-Task Step Type (2026-04-24)

The `git_task` step type was significantly upgraded on 2026-04-24 when the backend was migrated from self-hosted bare repositories to student-owned GitHub repos. The `GitTaskStep.tsx` component now includes a 3-state flow: GitHub connection check, OAuth connection prompt, and repo creation/verification. This makes git_task the 7th distinct step type in the LMS alongside block, table, quiz, python, sql, and notebook. See [[concepts/lms-git-task-github-migration]] for full details.

## Related Concepts

- [[concepts/lms-quiz-modes]] - The 4 quiz interaction modes (single, multi, input, match) with per-option explanations
- [[concepts/browser-python-runner]] - Pyodide-based Python execution with graph/output support
- [[concepts/monaco-editor-self-hosting]] - Monaco moved from CDN to self-hosted for CSP compliance and reliability
- [[concepts/css-theme-variable-debugging]] - Theme-aware pattern (`bg-card text-foreground`) applied to bookmark icon
- [[concepts/lms-notebook-platform-features]] - 14 platform-level notebook improvements: autosave, autograde, per-cell mentor comments
- [[concepts/monaco-editor-dynamic-height]] - Monaco height calculation fix for code cells
- [[concepts/pyodide-web-worker-architecture]] - Web Worker migration for non-blocking Python execution
- [[concepts/lms-git-task-github-migration]] - Git-task migration from self-hosted to GitHub student repos

## Sources

- [[daily/2026-04-22.md]] - Session (21:35): Complete rewrite of all 7+ step types; user rejected initial visuals; step types expanded to block/table/quiz/python/sql/notebook; old components deleted
- [[daily/2026-04-23.md]] - Session (11:25): Notebook 14-item improvement sprint; dual max-width layout (1200px code, 720px reading); Monaco height fix; Web Worker migration
- [[daily/2026-04-24.md]] - Session (~15:00): git_task step upgraded with GitHub OAuth flow, 3-state frontend, GitHub REST API backend
