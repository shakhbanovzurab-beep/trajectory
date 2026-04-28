---
title: "LMS Notebook Platform Features"
aliases: [notebook-improvements, jupyter-clone-features, notebook-autosave, notebook-autograde]
tags: [lms, frontend, notebook, education, architecture]
sources:
  - "daily/2026-04-23.md"
created: 2026-04-23
updated: 2026-04-23
---

# LMS Notebook Platform Features

On 2026-04-23, the Trajectory LMS notebook step received 14 improvements elevating it from a basic Jupyter visual clone to a platform-grade interactive notebook. Key additions include lazy Pyodide loading, Web Worker execution, autosave to localStorage, per-cell autograde via expected output comparison, mentor per-cell comments, and import/export of `.ipynb` files.

## Key Points

- **Lazy Pyodide loading:** WASM runtime loads only on first Run click, not on component mount — eliminates ~20MB load for theory-only sessions
- **Autosave:** Student code changes are saved to localStorage with 400ms debounce, keyed by `lms_nb_{stepId}` — survives page reload
- **Per-cell autograde:** Each cell can define `content.cells[i].expected_output`; the system compares actual output against expected for immediate pass/fail feedback
- **Mentor per-cell comments:** New `cell_index INT` column added to `lms_review_comments` table (migration `e5f7a9b1c3d2`) — mentors can comment on specific cells, not just the overall step
- **Course page width:** `max-w-[1200px]` for notebook/python/sql/table steps, 720px for reading/quiz — code-heavy steps get more horizontal space

## Details

The 14 improvements were implemented as a single batch rather than incrementally, driven by a user request to bring the notebook to production quality in one session. The improvements span three layers: infrastructure (Web Worker, lazy loading), student experience (autosave, streaming output, interrupt), and educational workflow (autograde, mentor comments, import/export).

The autosave mechanism uses `localStorage` as the persistence layer with a debounce of 400ms — fast enough to capture edits without overwhelming the storage API. Each step's code is stored under the key `lms_nb_{stepId}`, so different notebook steps maintain independent save states. On remount, the component checks localStorage first and restores the student's code if present, with the original content as fallback. This approach was chosen over server-side persistence because it requires no API calls and provides instant save/restore, though it means student work is tied to the browser/device.

Per-cell autograde works by comparing the cell's actual stdout output against the `expected_output` field defined in the course content. The comparison is exact (after whitespace trimming), which means course authors must carefully specify expected output including formatting. This is simpler than test-case-based grading (used in some competitive programming platforms) but sufficient for educational exercises where the goal is to reproduce a specific computation. The autograde result is shown per-cell as a pass/fail indicator, giving students immediate feedback without waiting for mentor review.

The mentor per-cell comments feature required a database schema change: adding `cell_index INT` to the `lms_review_comments` table via Alembic migration `e5f7a9b1c3d2`. Previously, review comments were attached to steps as a whole. With cell-level granularity, mentors can point to the specific cell where a student made an error, similar to line-level comments in code review tools. This significantly improves feedback precision for notebook-based assignments where different cells serve different purposes (data loading, processing, visualization).

The visual port from the user's WordPress-based notebook involved matching exact spacing, colors, and layout. A key finding was that Monaco Editor requires explicit pixel heights (see [[concepts/monaco-editor-dynamic-height]]) — the initial port used `height="auto"` which collapsed editors to 0px.

## Related Concepts

- [[concepts/pyodide-web-worker-architecture]] - Web Worker architecture for Pyodide execution with interrupt support
- [[concepts/monaco-editor-dynamic-height]] - Height calculation fix required for Monaco in notebook cells
- [[concepts/browser-python-runner]] - The Python execution engine used by notebook cells
- [[concepts/lms-step-component-architecture]] - The step type system containing the notebook step
- [[concepts/lms-quiz-modes]] - Another step type with automated grading capabilities

## Sources

- [[daily/2026-04-23.md]] - Session (11:25): 14 notebook improvements implemented — lazy Pyodide, Web Worker, autosave (localStorage, 400ms debounce, `lms_nb_{stepId}`), per-cell autograde via `expected_output`, mentor per-cell comments (`cell_index` column, migration `e5f7a9b1c3d2`), import/export .ipynb, course page width constraints
