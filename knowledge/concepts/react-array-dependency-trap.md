---
title: "React Array Dependency Trap"
aliases: [array-deps-infinite-loop, useeffect-array-reference, render-loop-pyodide, useref-array-fix]
tags: [react, debugging, frontend, performance, patterns]
sources:
  - "daily/2026-04-23.md"
created: 2026-04-23
updated: 2026-04-23
---

# React Array Dependency Trap

When a `useEffect` or `useCallback` dependency is an array created during render (e.g., `_packages(step.content)`), React's reference equality check triggers the effect on every render because each render produces a new array object. In the Trajectory LMS notebook, this caused a catastrophic infinite loop: render → new array → useEffect fires → loads 20MB Pyodide WASM → state update → re-render → new array → repeat.

## Key Points

- Arrays and objects in React hook dependency lists are compared by reference, not by value — a new array `[]` is never equal to the previous `[]`
- In the notebook component, `packages = _packages(step.content)` created a new array every render, used as a `useEffect` dependency
- The effect loaded Pyodide (~20MB WASM), which on completion set state, triggering a re-render, restarting the cycle
- Fix: store the array in a `useRef` and synchronize it via a separate `useEffect` that only runs when the serialized content actually changes
- This is a specific instance of the general React rule: never use unstable references (new objects/arrays/functions) as hook dependencies

## Details

The bug manifested as the notebook component hanging immediately on mount, with network DevTools showing repeated 20MB WASM downloads. The root cause was a three-step cycle: (1) the component renders, calling `_packages(step.content)` which returns a new array, (2) this array is used as a `useEffect` dependency, and since it's a new reference, the effect fires, (3) the effect initiates Pyodide loading, which on completion updates component state, triggering step (1) again. The cycle was invisible at the code level because `_packages()` returned the same *values* each time — but React's `Object.is()` comparison checks reference identity, not deep equality.

The fix uses `useRef` to hold the packages array as a stable reference. A separate `useEffect` watches a primitive-serialized version of the content (e.g., `JSON.stringify(step.content)` or a hash) and updates the ref only when the underlying data actually changes. The original effect then references `packagesRef.current` instead of the computed array, breaking the re-render cycle. This pattern — deriving a ref from a computed value, guarded by a stable dependency — is the standard React approach for using derived arrays/objects in effect dependencies.

This pitfall is distinct from but related to the component extraction closure pitfall documented in [[concepts/component-extraction-closure-pitfalls]]. Both involve React's sensitivity to reference identity — closures create new function references, computed values create new object references — but the symptoms differ: closure pitfalls cause missing data, while dependency pitfalls cause infinite loops.

## Related Concepts

- [[concepts/component-extraction-closure-pitfalls]] - Another React reference-identity pitfall, causing missing data rather than infinite loops
- [[concepts/pyodide-web-worker-architecture]] - The Pyodide system where this bug was discovered
- [[concepts/browser-python-runner]] - The Python runner affected by the infinite reload
- [[concepts/react-doctor-lint-patterns]] - React patterns enforced by tooling to prevent these issues

## Sources

- [[daily/2026-04-23.md]] - Session (11:25): `_packages(step.content)` created new array every render → useEffect infinite loop → 20MB Pyodide WASM reload cycle; fixed with useRef + sync useEffect
