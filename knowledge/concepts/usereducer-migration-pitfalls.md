---
title: "useReducer Migration Pitfalls"
aliases: [usestate-to-usereducer, reducer-refactoring-gotchas]
tags: [react, refactoring, frontend, tooling, debugging]
sources:
  - "daily/2026-04-16.md"
created: 2026-04-16
updated: 2026-04-16
---

# useReducer Migration Pitfalls

Refactoring a React component from multiple `useState` calls to a single `useReducer` is a common pattern to satisfy react-doctor's 5+ `useState` warning. However, the mechanical transformation — replacing `setState(value)` with `dispatch({ type: 'SET_FIELD', payload: value })` — has specific pitfalls when performed via automated find-and-replace, particularly with tools like the `Edit` tool's `replace_all` mode.

## Key Points

- `replace_all` with `setState(value)` → `dispatch({...})` patterns can break syntax when closing brackets and parentheses don't align across all call sites
- Inline callbacks (e.g., `onOpenChange={(open) => setDialogOpen(open)}` on Dialog components) are easily missed during manual auditing of setter call sites
- Every `useState` setter must be found and replaced — missing even one causes a runtime error (`setX is not a function`)
- The refactoring is not purely mechanical: some setters use functional updates (`setState(prev => ...)`) which require different dispatch patterns
- Verification must be per-replacement, not batch — a single broken replacement can cascade into multiple syntax errors that obscure the root cause

## Details

When react-doctor flags a component for having 5+ `useState` calls, the standard fix is to consolidate the state into a single `useReducer` with a typed action discriminator. The state shape becomes an object with all the previous state variables as fields, and each setter becomes a dispatch call. While conceptually straightforward, the refactoring touches every line that reads or writes any of the consolidated state variables, making it one of the highest-touch-count refactors in React code.

The specific danger with automated replacement (`replace_all`) is that `setState(value)` patterns are not uniform across a component. A simple `setLoading(true)` replaces cleanly, but `setSelectedPvz(pvz)` inside a nested callback with additional closing brackets can produce mismatched parentheses when the replacement string has a different bracket structure. For example, replacing `setX(value)` with `dispatch({ type: 'SET_X', payload: value })` adds an extra layer of braces, and if the original call was part of a chained expression or ternary, the resulting syntax may be invalid. The 2026-04-16 session encountered this with `ShopOrderDetail.tsx` where line 236 had a missing `)` after the automated replacement.

The second pitfall is completeness. React components often pass setters as callback props to child components (e.g., `<Dialog onOpenChange={setDialogOpen}>`) or use them in inline arrow functions within JSX. These call sites are scattered throughout the JSX return, far from the state declarations at the top of the component. A systematic audit requires searching for every occurrence of each setter name, not just the obvious ones near the state declaration. Missing a single setter produces a runtime error when that code path executes, which may not surface during initial testing if the affected UI element is behind a conditional render.

## Related Concepts

- [[concepts/react-doctor-lint-patterns]] - The 5+ useState rule that triggers useReducer migrations
- [[concepts/shop-quick-buy-flow]] - The specific refactoring that encountered these pitfalls in ShopOrderDetail.tsx
- [[concepts/component-extraction-closure-pitfalls]] - Another refactoring pattern where mechanical transformation breaks runtime behavior

## Sources

- [[daily/2026-04-16.md]] - Session (16:37): replace_all broke syntax in ShopOrderDetail.tsx during useState→useReducer migration; inline callbacks on Dialog components were missed; line 236 had missing `)` after automated replacement
