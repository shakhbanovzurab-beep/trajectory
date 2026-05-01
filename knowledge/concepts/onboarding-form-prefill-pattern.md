---
title: "Onboarding Form Prefill from Async User Data"
aliases: [onboarding-prefill, useeffect-prefill, applieduserid-ref, async-form-init]
tags: [react, patterns, frontend, onboarding, state-management]
sources:
  - "daily/2026-05-01.md"
created: 2026-05-01
updated: 2026-05-01
---

# Onboarding Form Prefill from Async User Data

When a multi-step form (e.g., onboarding) should prefill its fields from an authenticated user object that is not available at mount time — because it is fetched asynchronously or loaded from a store — a `useReducer` initialized with empty values combined with a `useEffect` + guard ref is the correct pattern. This prevents the form from reinitializing on every render while still populating fields once the user data becomes available.

## Key Points

- `useReducer` (or `useState`) initialized at mount time sees `user === null` if auth data hasn't loaded yet — fields start empty
- A `useEffect` watching `user` applies prefill values once user data arrives, but must be guarded against re-firing
- A `useRef` (e.g., `appliedUserId`) stores the ID of the user whose data was applied — the effect no-ops if it has already run for this user, preserving any edits the user has made since
- This avoids the `useState from prop` anti-pattern (react-doctor warning): do not pass user fields as `useState` initial values, which creates a stale snapshot
- The guard ref also prevents double-application if the parent re-renders and `user` object reference changes while the same user is logged in

## Details

The Trajectory onboarding form (`Step1.tsx` or equivalent) collects name, email, phone, and other fields. These should be pre-populated from the authenticated user's profile to reduce friction. The problem is that the form component may mount before the user object is available in the store, so the reducer initializes with empty strings.

The naive fix — initializing `useState` with `user.name ?? ""` — is flagged by react-doctor as `useState from prop`. More importantly, it creates a one-time snapshot: if `user` loads 200ms after mount, the initial state has already been set to `""` and never updates.

The correct pattern:

```tsx
const appliedUserId = useRef<string | null>(null);

useEffect(() => {
  if (!user || appliedUserId.current === user.id) return;
  appliedUserId.current = user.id;
  dispatch({ type: 'PREFILL', payload: { name: user.name, email: user.email } });
}, [user]);
```

The `appliedUserId.current === user.id` guard is the critical piece. Without it, the effect would re-fire on every render where `user` is truthy, overwriting any edits the user has typed. With it, prefill happens exactly once per user identity. If the user navigates away and comes back as a different user (logout/login), the ref holds the previous user's ID, so the new user's data is applied correctly.

This pattern generalizes beyond onboarding: any form that should be pre-populated from async data (edit profile pages, pre-filled checkout, returning user flows) benefits from the same useEffect + guard ref approach.

## Related Concepts

- [[concepts/react-doctor-lint-patterns]] — `useState from prop` is a react-doctor warning; this pattern is the correct alternative
- [[concepts/trajectory-onboarding-flow]] — The onboarding feature where this pattern was applied
- [[concepts/usereducer-migration-pitfalls]] — Related pitfall when migrating multiple useState fields to a reducer; prefill via dispatch requires all state to be in the reducer
- [[concepts/react-array-dependency-trap]] — Another useEffect dependency pitfall: object identity vs value equality

## Sources

- [[daily/2026-05-01.md]] — Session (04:22): ФИО/email not prefilling in onboarding because `useReducer` initialized at mount when `user` was `null`; fixed with `useEffect` + `appliedUserId` ref for single application without overwriting user edits
