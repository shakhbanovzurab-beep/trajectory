---
title: "Pyodide Web Worker Architecture"
aliases: [pyodide-worker, web-worker-python, pyodide-interrupt, pyodide-streaming]
tags: [lms, frontend, pyodide, web-worker, architecture, performance]
sources:
  - "daily/2026-04-23.md"
created: 2026-04-23
updated: 2026-04-23
---

# Pyodide Web Worker Architecture

On 2026-04-23, Pyodide execution in the Trajectory LMS was moved from the main thread to a dedicated Web Worker (`frontend/public/pyodide-worker.js`). This prevents the ~20MB WASM runtime from blocking the UI during loading and execution. The architecture uses SharedArrayBuffer for code interruption with a fallback to worker terminate-and-respawn, and streams stdout via `postMessage` chunks instead of buffering the full output.

## Key Points

- Pyodide moved to a Web Worker to prevent main-thread blocking during WASM load (~20MB) and code execution
- Code interruption uses SharedArrayBuffer with `Atomics.wait()` in the worker — the main thread sets a flag to signal stop
- Fallback for environments without Cross-Origin Isolation (required for SharedArrayBuffer): terminate the worker and respawn a fresh one
- Stdout streaming via `postMessage` chunks replaces buffered output — students see print output appear line-by-line during long-running code
- Lazy loading: Pyodide WASM is loaded only on first Run click, not on component mount — eliminates the 20MB load penalty for students who only read theory steps

## Details

The original Pyodide integration loaded and executed Python code on the browser's main thread. This caused two problems: the initial WASM load (~20MB download + compilation) froze the UI for several seconds, and long-running student code (e.g., training loops, large iterations) made the page unresponsive until execution completed. Moving Pyodide to a Web Worker solves both issues — the worker runs on a separate thread, so the main thread remains responsive for scrolling, clicking, and UI updates throughout.

The interrupt mechanism is the most architecturally significant decision. When a student wants to stop a running program (e.g., an infinite loop), the main thread needs to signal the worker to halt execution. SharedArrayBuffer provides a zero-copy shared memory region visible to both threads. The main thread writes a flag to the buffer using `Atomics.store()`, and the worker periodically checks the flag via Pyodide's `setInterruptBuffer()` API. When the flag is set, Pyodide raises a `KeyboardInterrupt` in the running Python code, providing a clean stop. However, SharedArrayBuffer requires Cross-Origin Isolation headers (`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`) — if these headers are not configured, the fallback is to call `worker.terminate()` and create a new worker instance. The terminate approach is less clean (it loses any in-memory state and requires re-loading Pyodide) but works universally.

Stdout streaming changes the user experience for iterative code. Previously, all print output was collected in a buffer and displayed after execution completed. With the worker architecture, each `print()` call in Python triggers a `postMessage` from the worker to the main thread, which appends the output to the displayed result incrementally. This means students running a training loop see loss values appear one by one, providing immediate feedback that the code is progressing. The streaming approach uses the same `postMessage` channel as the final result, distinguished by a message type field.

A critical bug was discovered during this work: `packages = _packages(step.content)` in the notebook component created a new array reference on every render, which was used as a `useEffect` dependency. Since arrays are compared by reference in JavaScript, every render triggered the effect, which re-loaded Pyodide's 20MB WASM — causing an infinite loop of downloads. The fix replaced the array dependency with a `useRef` that synchronizes via a separate `useEffect`, breaking the re-render cycle. See [[concepts/react-array-dependency-trap]] for the general pattern.

## Related Concepts

- [[concepts/browser-python-runner]] - The Python runner that now uses this Web Worker architecture
- [[concepts/lms-step-component-architecture]] - The step component system containing Python and notebook steps
- [[concepts/monaco-editor-self-hosting]] - Monaco editor used alongside the Web Worker for code editing
- [[concepts/react-array-dependency-trap]] - The infinite loop bug caused by array deps, discovered during this work

## Sources

- [[daily/2026-04-23.md]] - Session (11:25): Pyodide moved to Web Worker; interrupt via SharedArrayBuffer with terminate-and-respawn fallback; streaming stdout via postMessage; lazy load on first Run; infinite loop bug from array dependency in useEffect
