---
title: "Auth Loading State Pattern (Preventing Routing Flash)"
aliases: [onboarding-flash, auth-null-flash, loading-before-routing, user-null-guard]
tags: [react, patterns, frontend, onboarding, auth, ux]
sources:
  - "daily/2026-05-01.md"
created: 2026-05-01
updated: 2026-05-01
---

# Auth Loading State Pattern (Preventing Routing Flash)

When a component's routing logic depends on the authenticated user object (e.g., deciding whether to show an onboarding flow or redirect to a dashboard), a visible flash of the wrong page occurs if the component renders before auth state has resolved. The fix is to render a `<Loading />` spinner while `user === null`, deferring all routing decisions until user data is available.

## Key Points

- The flash occurs because `user` is `null` at initial render (before the auth store/query resolves), and routing conditions like `if (!user.onboarding)` evaluate incorrectly against `null`
- Fix: add an explicit `if (user === null) return <Loading />` guard at the top of the component, before any routing logic
- This is distinct from the form prefill pattern — loading state prevents the wrong *page* from flashing; prefill populates *fields* within the correct page
- The guard must distinguish `null` (not yet loaded) from a user object with nullable fields (e.g., `user.onboarding === null` is intentional loaded state)
- Applies to any route that branches on auth-dependent conditions: onboarding detection, role-based redirects, subscription checks

## Details

The Trajectory student onboarding suffered from a visible flash: on page load, the onboarding flow would briefly show the wrong step or the platform dashboard before snapping to the correct onboarding screen. The root cause was that the routing component rendered immediately on mount, evaluated routing conditions against a `null` user (the auth store's initial state before the async user fetch completes), and made incorrect routing decisions. By the time the user data arrived and the component re-rendered, the user had already seen a flash of wrong content.

The fix is a simple guard at the top of the routing component:

```tsx
if (user === null) return <Loading />;
// Now user is guaranteed to be loaded — safe to evaluate routing conditions
if (!user.onboarding) { /* redirect to onboarding */ }
```

The critical distinction is between `null` (auth check not yet complete) and a defined user object (auth complete, data available). Some auth stores initialize `user` as `undefined` rather than `null` — in that case, the guard would be `if (user === undefined) return <Loading />`. The implementation should match the store's sentinel value for "loading" vs "loaded" state.

This pattern is the complement to the form prefill pattern. While [[concepts/onboarding-form-prefill-pattern]] handles the case where the correct page is shown but form fields need population from async user data, the loading state pattern handles the case where the wrong page is shown briefly before the correct routing decision can be made. Both are caused by the same underlying issue — async auth state — but they manifest and are fixed differently: loading state is about navigation/routing, prefill is about data population within a page.

The same pattern applies beyond onboarding: any page that makes routing decisions (e.g., redirecting non-subscribers to a paywall, routing admins to admin dashboards) must guard against the `null` state or risk a flash of the wrong destination.

## Related Concepts

- [[concepts/onboarding-form-prefill-pattern]] — The complementary pattern for populating form fields once auth loads; this pattern prevents the wrong page from showing first
- [[concepts/trajectory-onboarding-flow]] — The onboarding flow where both the flash and prefill issues were discovered and fixed
- [[concepts/react-doctor-lint-patterns]] — `useState from prop` warnings arise when trying to snapshot user state at mount; this pattern avoids needing to snapshot at all

## Sources

- [[daily/2026-05-01.md]] — Session (08:59): Onboarding flash caused by routing logic running before `user` loaded from auth store; fixed by rendering `<Loading />` while `user === null`, deferring all routing decisions until user data is available
