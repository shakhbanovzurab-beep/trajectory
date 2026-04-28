---
title: "Browser-Based Python Runner"
aliases: [pyodide-runner, python-step, python-graphs, lms-python]
tags: [lms, frontend, pyodide, python, education, code-execution]
sources:
  - "daily/2026-04-22.md"
  - "daily/2026-04-23.md"
created: 2026-04-22
updated: 2026-04-23
---

# Browser-Based Python Runner

The Trajectory LMS Python step (`PythonStep.tsx`) executes Python code directly in the browser using Pyodide (CPython compiled to WebAssembly). The runner supports full output types: numbers, strings, iteration results, and graphs rendered via Recharts. A hints function provides progressive assistance to students without revealing the full solution.

## Key Points

- Python execution runs entirely in the browser via Pyodide — no backend round-trip required
- Output types include plain text (print output), numeric results, string results, and **graphs** rendered as Recharts components
- A hints function provides progressive hints to help students who are stuck, without giving away the answer
- Graph output requires bridging Pyodide's Python environment to React's Recharts — Python code produces data structures that are serialized and rendered by React
- The Python output component lives at `frontend/src/components/learn/PythonOutput.tsx`
- Pyodide library is managed via `frontend/src/lib/pyodide.ts`

## Details

The Pyodide-based runner was chosen over a backend execution model for several reasons: it eliminates server-side sandbox security concerns for student code (the browser sandbox is the containment boundary), removes network latency from the code-run feedback loop, and scales horizontally without backend compute costs — each student's browser handles its own execution. The tradeoff is a larger initial page load (Pyodide is ~10-15MB) and limited access to Python packages (only packages compiled to WebAssembly are available).

Graph support is the most technically interesting aspect of the runner. When Python code produces plot-like data structures (e.g., matplotlib-style or raw data arrays), the output is serialized from the Pyodide environment and passed to a React component (`PythonOutput.tsx`) that renders it using Recharts. This approach avoids the complexity of running matplotlib's rendering pipeline in WebAssembly (which would require canvas/SVG manipulation from the Pyodide side) and instead leverages React's existing charting infrastructure. The Recharts integration currently has a known issue: `width(-1) height(-1)` warnings caused by container sizing, which has not been addressed as of 2026-04-22.

The hints system provides a sequence of progressively more specific hints for each exercise. Students can request hints one at a time, with each hint revealing more about the approach without giving the complete solution. This is a standard progressive disclosure pattern in educational software — it balances between leaving students frustrated (no hints) and removing the learning value (showing the answer immediately).

The code editor for the Python step uses self-hosted Monaco Editor (see [[concepts/monaco-editor-self-hosting]]), providing syntax highlighting, autocompletion, and a familiar IDE-like experience. The combination of Monaco for editing and Pyodide for execution creates a complete in-browser Python development environment within the LMS.

## Architecture Update (2026-04-23)

The Pyodide runner was migrated from main-thread execution to a dedicated Web Worker on 2026-04-23, preventing the ~20MB WASM payload from blocking the UI. Key changes: lazy-loading (Pyodide downloads only on first Run), streaming stdout via `postMessage` chunks, and interrupt support via SharedArrayBuffer with terminate+respawn fallback. See [[concepts/pyodide-web-worker-architecture]] for full details.

A critical bug was also fixed: `_packages(step.content)` created a new array reference every render, causing an infinite `useEffect` loop that repeatedly triggered Pyodide WASM downloads. The fix stabilized the array via `useRef`. See [[concepts/react-array-dependency-trap]].

## Related Concepts

- [[concepts/lms-step-component-architecture]] - The step type system that Python is part of
- [[concepts/monaco-editor-self-hosting]] - Monaco editor used as the code input for Python steps
- [[concepts/sandbox-hardening]] - Backend sandbox hardening for server-side Python; the browser runner avoids this by running client-side
- [[concepts/lms-quiz-modes]] - Another interactive step type with feedback mechanisms
- [[concepts/pyodide-web-worker-architecture]] - Web Worker migration for non-blocking execution, lazy-load, and interrupt support
- [[concepts/react-array-dependency-trap]] - Infinite loop bug from array recreation in useEffect dependencies
- [[concepts/monaco-editor-dynamic-height]] - Height calculation fix for Monaco in code cells

## Sources

- [[daily/2026-04-22.md]] - Session (21:35): Python runner must support full output (numbers, strings, iterations, graphs) + hints function; Recharts width(-1) height(-1) warnings present; Pyodide managed via frontend/src/lib/pyodide.ts
- [[daily/2026-04-23.md]] - Session (11:25): Migrated to Web Worker; fixed infinite loop from _packages() array recreation; added lazy-load, streaming stdout, SharedArrayBuffer interrupt
