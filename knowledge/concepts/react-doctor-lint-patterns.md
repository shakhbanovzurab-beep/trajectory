---
title: "react-doctor Lint Patterns"
aliases: [react-doctor-warnings, react-doctor-rules]
tags: [react, linting, frontend, tooling]
sources:
  - "daily/2026-04-14.md"
  - "daily/2026-04-15.md"
  - "daily/2026-04-16.md"
  - "daily/2026-05-01.md"
  - "daily/2026-05-30.md"
  - "daily/2026-06-01.md"
  - "daily/2026-06-13.md"
  - "daily/2026-06-14.md"
created: 2026-04-14
updated: 2026-06-14
---

# react-doctor Lint Patterns

Specific react-doctor warnings encountered during Trajectory development and their recommended fixes. These patterns help maintain the 100/100 react-doctor score required by project guidelines.

## Key Points

- `useState` initialized from a prop triggers a warning — use `useRef` or pass the prop directly instead of copying it into state
- Components with 5+ `useState` calls trigger a warning — consolidate into `useReducer`
- `<label>` elements without an associated `<input>` trigger an accessibility warning — use `<p>` or another semantic element if there is no input to associate
- The dead code check in react-doctor occasionally crashes — this is a pre-existing bug in the tool, not in project code
- `autoFocus` on input elements triggers a react-doctor warning — use a callback ref (`ref={el => el?.focus()}`) instead
- `js-flatmap-filter` warns when `.filter().map()` or similar chains can be replaced by `.flatMap()` — 5 instances fixed across the codebase on 2026-04-15
- `query-mutation-missing-invalidation` warns when a `useMutation` does not invalidate related queries — 17 instances fixed across ~13 files on 2026-04-15
- The `--no-dead-code` flag bypasses the dead code check entirely; required as a workaround for `TypeError: issues.files is not iterable` bug in react-doctor
- **Orphaned/unused component files** trigger a warning — after removing a feature or flow step, the component file must also be deleted; leaving it in the codebase causes a react-doctor score drop
- **Orphaned imports** trigger a warning — when removing menu entries, JSX elements, or call sites, also remove the now-unused icon imports (e.g., `ArrowLeft`, `User`, `SettingsIcon`) and hook imports (`useNavigate`, `logout`) to keep the score at 100
- **`react-example` in the output header signals a misconfigured run** — when `react-doctor` starts without the project config (wrong cwd, or a scope that doesn't include `react-doctor.config`), the header shows `react-example` and the score reflects unsuppressed repo-wide findings rather than the project's actual lint state; a proper run shows a "Great" header without `react-example`
- **`react-doctor` may not actually be installed in this project** — running `npx react-doctor` on 2026-06-13 returned a generic demo output (a `react-example` share link), not a real score against the codebase; this is distinct from the misconfigured-run case above (which still produces real findings) — here the tool is entirely absent and any "score" reported is meaningless; verify the binary actually exists in `node_modules` before trusting output, and fall back to `tsc --noEmit` + lint when it doesn't
- **`valid*`/`safe*` helper naming satisfies URL-param / external-input validation rules without suppression** — when react-doctor flags a `useSearchParams()` read or other external-input access as unvalidated, wrapping the read in a helper named `validateRole()` / `safeRedirect()` / `validateX()` counts as legitimate validation rather than a cheat; the rule recognizes the naming convention and accepts an explicit allowlist body (e.g., `validateRole(raw): Role | null` returning `null` for non-allowlisted values) as the proper fix, rather than forcing `// eslint-disable` style suppressions
- These patterns are enforced as part of the project's 100/100 score requirement

## Details

The `useState` from prop pattern is a common React anti-pattern where a component copies a prop into local state during initialization (`const [value, setValue] = useState(prop)`). This creates a stale copy that diverges from the prop if the parent re-renders with a new value. react-doctor flags this because it almost always indicates a bug. The fix depends on intent: if the component needs to track the value locally (editable form field), use `useRef` for the initial value; if it just needs the value, use the prop directly without state.

The 5+ `useState` threshold signals that a component's state has grown complex enough to benefit from `useReducer`. With many independent state variables, it becomes difficult to reason about state transitions, especially when multiple state updates need to happen atomically. `useReducer` centralizes state transitions in a single function, making the logic more predictable and testable.

The `<label>` without `<input>` warning catches a semantic HTML issue: `<label>` elements are specifically meant to be associated with form controls. Using `<label>` for non-form text (e.g., as a styled text element) is semantically incorrect and creates accessibility problems for screen readers. The fix is to use the appropriate HTML element — typically `<p>`, `<span>`, or another text element.

The `autoFocus` prop on `<input>` elements triggers a react-doctor warning because it can cause accessibility issues (unexpected focus shifts) and layout jank. The recommended alternative is a callback ref pattern: `ref={el => el?.focus()}`. This achieves the same effect (focusing the input on mount) but is explicit and avoids the lint warning. This pattern was used in the inline table editing feature for the shop product management view.

The `js-flatmap-filter` rule flags patterns where `.filter(...).map(...)` or `.map(...).filter(...)` chains can be simplified to a single `.flatMap(...)` call. This is a minor code quality improvement that reduces intermediate array allocations and improves readability. Five instances were fixed across the Trajectory frontend on 2026-04-15.

The `query-mutation-missing-invalidation` rule is one of the most impactful react-doctor checks. It detects `useMutation` calls that modify server state but do not call `queryClient.invalidateQueries()` for the affected query keys. Without invalidation, the React Query cache retains stale data after a mutation, causing the UI to show outdated information until the next refetch. On 2026-04-15, 17 instances were fixed across approximately 13 files spanning channels, direct messages, shop, and admin panel features. See [[concepts/react-query-mutation-invalidation]] for detailed analysis.

The dead code detection crash is a known intermittent issue in react-doctor's analysis pass (`TypeError: issues.files is not iterable`). It does not indicate a problem with the project code. As of 2026-04-15, the workaround is to run react-doctor with the `--no-dead-code` flag, which bypasses the dead code check entirely. This is a band-aid — the underlying bug should be monitored for an upstream fix.

Orphaned component files are flagged as warnings by react-doctor's unused-file check. When a feature is removed or a multi-step flow is shortened (e.g., deleting an onboarding step), the component file for that step must be deleted as well. Leaving `Step8Notifications.tsx` in the codebase after the notifications step was removed from the onboarding flow caused a react-doctor score drop; deleting the file restored 100/100. The rule of thumb: every code-change that removes a user-visible feature should also remove its backing component file.

The `valid*`/`safe*` helper-naming convention emerged from the Login.tsx security review on 2026-06-14. A URL-param read `searchParams.get('role')` was flagged because the value flows directly into `setRole(...)` without any validation — an attacker could craft a link with an arbitrary `role` string and bypass UI assumptions. The wrong fix would be to suppress the rule with `// eslint-disable` and call it done. The right fix is to extract a `validateRole(raw): Role | null` helper that returns the value if it appears in an explicit allowlist (e.g., `['student', 'employer', 'admin']`) and `null` otherwise. The rule recognizes the `validate*` naming as legitimate validation, the allowlist body is real security work (this is the same pattern as [[concepts/react-href-xss-validation]] for scheme allowlisting), and no suppression is needed. This convention scales: any external-input boundary (URL params, postMessage, query strings, form data parsed without a schema) can be made safe by wrapping in a properly-named helper. The convention is also self-documenting — code reviewers see `validateRole()` and immediately know the value has been bounded.

## Related Concepts

- [[concepts/admin-panel-feature-parity]] - Admin panel porting work will need to maintain react-doctor 100/100 score
- [[concepts/component-extraction-closure-pitfalls]] - Another react-specific pattern that causes bugs during refactoring
- [[concepts/channel-admin-system]] - useReducer consolidation applied during channel admin implementation
- [[concepts/react-query-mutation-invalidation]] - Detailed analysis of the query-mutation-missing-invalidation pattern
- [[concepts/usereducer-migration-pitfalls]] - Detailed pitfalls encountered during automated useState→useReducer migration
- [[concepts/react-doctor-diff-scope-pitfall]] - `--diff` mode scans the entire dirty working tree, not just task-changed files — score can be misleading
- [[concepts/react-href-xss-validation]] - Same allowlist/validator pattern applied to `href` attributes; the `valid*`/`safe*` helper-naming convention generalizes both URL-param and href-scheme validation
- [[concepts/ios-pwa-push-notification-resilience]] - Related anti-pattern (`.catch(() => {})` silent-swallow) that doctor rules also discourage; the resilience pattern there is the explicit alternative

## Sources

- [[daily/2026-04-14.md]] - Session (09:37): Encountered useState-from-prop, 5+ useState, and label-without-input warnings during livestream implementation; noted dead code check crash as pre-existing bug
- [[daily/2026-04-14.md]] - Session (13:20): autoFocus warning discovered during inline table editing; callback ref pattern adopted as the fix
- [[daily/2026-04-14.md]] - Session (14:05): 3 setState calls in useEffect consolidated into single useReducer-style state object for channel admin feature
- [[daily/2026-04-15.md]] - Session (12:31): 22 warnings fixed (5 js-flatmap-filter + 17 query-mutation-missing-invalidation); --no-dead-code flag used as workaround for TypeError bug
- [[daily/2026-04-16.md]] - Session (16:37): 5+ useState in ShopOrderDetail.tsx triggered useReducer refactor after adding PVZ/recipient state for quick-buy flow
- [[daily/2026-05-01.md]] - Session (05:00): Step8Notifications.tsx orphaned after onboarding flow reduction — deleting the unused file restored react-doctor 100/100; confirmed orphaned files are flagged as warnings
- [[daily/2026-05-30.md]] - Session (18:16): `react-doctor --diff` reported 94/100 after a commit, but the score reflected ~40 unrelated dirty files; see [[concepts/react-doctor-diff-scope-pitfall]] for the scoping issue
- [[daily/2026-06-01.md]] - Session (11:16): Employer mobile header audit showed 91/100, traced to a `react-example` header (config not loaded → repo-wide scan with 66 unrelated findings); proper run with project config gave 100/100. Same session removed `ArrowLeft`/`User`/`SettingsIcon`/`useNavigate`/`logout` imports orphaned by "Ещё" menu pruning while keeping `UserCog` for the surviving Team item
- [[daily/2026-06-13.md]] - Session (19:06): Discovered that `react-doctor` isn't actually installed in this project — running it returned a generic demo (`react-example` share link), not a real score; fall back to `tsc --noEmit` and `npm run lint` for verification (noted that the current `npm run lint` has many pre-existing type errors in unrelated files like MeetingRoom, EmployerCalendar, and `import.meta.env` at Login.tsx:444 — not a regression from the dialog/logo fix)
- [[daily/2026-06-14.md]] - Session (08:54): Login.tsx security review — URL `role` param flagged as unvalidated; resolved by extracting `validateRole(raw): Role | null` allowlist helper rather than suppressing the rule; the `valid*`/`safe*` naming convention recognized by doctor as legitimate validation, no suppression needed; commit range `61c48a5..7a30cb4`; `/security-review` returned no HIGH/MEDIUM findings; deferred vite 8 major upgrade despite transitive `esbuild` audit noise (dev-only, breaking-change risk outweighs doctor-irrelevant warning); deferred `react-doctor.config.json` → `doctor.config.json` rename (deprecated filename warning)
