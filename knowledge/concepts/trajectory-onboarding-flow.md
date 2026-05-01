---
title: "Trajectory Onboarding Flow"
aliases: [onboarding-steps, student-onboarding, onboarding-architecture]
tags: [frontend, onboarding, architecture, ux]
sources:
  - "daily/2026-05-01.md"
created: 2026-05-01
updated: 2026-05-01
---


# Trajectory Onboarding Flow

The Trajectory student onboarding guides new users through profile setup after registration. As of 2026-05-01 it consists of 6 steps (reduced from 8 after the portfolio step and notification step were removed). The flow collects personal info, academic details, course/year selection, and preferences, then should redirect users into the platform on completion.

## Key Points

- **6 steps total** — Step 6 (portfolio) deleted first (8→7), then `Step8Notifications.tsx` deleted (7→6); both files removed from codebase
- **Course range 1–7** — Both backend schema and frontend `SelectableGrid` updated to accept years 1–7; 1st-year option removed from the grid (specific product decision, reason unspecified)
- **"Магистратура" capitalized** — Course labels now show "Магистратура" with a capital М in step 2 options (2–4, выпускник, Магистратура 1–2)
- **Employer routing fixed** — Employers with `onboarding === null` now redirect to `/onboarding` after login; routing was missing before Session (05:00)
- **GPA scale corrected** — GPA field range changed from 0–5 to 0–100 in both Pydantic schema and `Step2Education` frontend component (Session 08:59)
- **Onboarding flash fixed** — `<Loading />` rendered while `user === null`, deferring routing decisions until auth resolves (Session 08:59)
- **INN autofill implemented** — DaData API integrated for automatic company data population on INN input; FNS was unreachable (Session 08:59)
- **Pending bug:** After completing onboarding, no redirect occurs — the user is sent back to the start of the onboarding flow instead of into the platform

## Details

The onboarding is implemented as a multi-step form with a `useReducer` for state. Step 1 collects personal info (name, email, phone) and prefills from the authenticated user object via a `useEffect` + guard ref pattern (see [[concepts/onboarding-form-prefill-pattern]]). Step 2 collects academic details including GPA (an optional float field that required Pydantic type coercion guards — see [[concepts/pydantic-type-coercion]]).

Two steps were removed as product decisions. The portfolio step (previously step 6) was deleted first — `Step6Portfolio.tsx` removed, routing/step-count updated, reducing from 8 to 7 steps. The notifications preferences step (`Step8Notifications.tsx`, the last step) was deleted subsequently, reducing from 7 to 6 steps. Deleting the orphaned `Step8Notifications.tsx` was required to restore react-doctor 100/100 — react-doctor flags unused component files as warnings (see [[concepts/react-doctor-lint-patterns]]).

The course/year selection uses a `SelectableGrid` component where students pick their year (1st–7th year, graduate, Master's 1–2). The range was extended to 7 (previously capped at some lower bound) to accommodate more course years. The 1st-year course was deliberately excluded from the `SelectableGrid` despite being in the valid data range — first-year students apparently follow a different path or aren't the target audience for the platform's current offerings.

## Employer Flow

Employer routing was partially fixed in Session (05:00). Employers who have completed registration but have `onboarding === null` are now redirected to `/onboarding` after login. The employer onboarding flow itself has not yet been designed or built — the routing fix ensures employers land in the right place once a flow exists. A debugging lesson from this session: a 400 error during employer registration testing turned out to be a duplicate email in the database (test account `zurab@shakhbanov.ru` already existed), not a code bug. FastAPI's `HTTPException` does not include a stack trace in logs — use `curl` directly against the endpoint to verify behavior before hunting logs.

## Session 08:59 — Four Bug Fixes

Session (08:59) addressed four bugs discovered during end-to-end onboarding testing:

1. **Student onboarding flash** — The onboarding component routed based on `user` before the auth store resolved, causing a brief flash of the wrong step. Fixed by rendering `<Loading />` while `user === null` (see [[concepts/auth-loading-state-pattern]]).

2. **INN autofill not working** — DaData API was integrated to auto-populate company fields on INN input. The original plan to use FNS (Federal Tax Service) failed because FNS endpoints were unreachable from the server. A free DaData API key was added to `.env`. The lookup now triggers automatically on INN input — no search button required (see [[concepts/dadata-inn-lookup]]).

3. **Employer step 1 blocked** — Related to the routing/auth state issue; fixed as part of the flash fix.

4. **GPA 422 error (scale 0–5 instead of 0–100)** — The GPA field had a validation range of 0–5 in both the Pydantic schema and the frontend component, instead of the correct 0–100. This is a separate issue from the empty-string coercion bug (see [[concepts/pydantic-type-coercion]]): the scale validation caused students entering, e.g., 85 to receive a 422. Both the Pydantic schema and `Step2Education.tsx` were updated to use 0–100.

An additional operational lesson: 502 errors appeared after `docker compose build --no-cache` because the old container left a dangling `pg_advisory_lock` that blocked the new container's DB initialization. The safer restart command is `docker compose restart backend` rather than a full rebuild when DB state should be preserved.

### Remaining Work

1. **Post-onboarding redirect bug** — Completing all 6 steps restarts the onboarding instead of redirecting into the platform. The completion handler does not set the "onboarding complete" flag or navigate to the dashboard.
2. **Employer onboarding** — Employer users have routing to `/onboarding` but no actual flow. A flow needs to be designed and built.
3. **Recharts warnings** — `width=-1 height=-1` console warnings in browser (chart container sizing issue); `minWidth: 0` or explicit dimensions needed on chart wrappers.

## Related Concepts

- [[concepts/onboarding-form-prefill-pattern]] — The useEffect + ref pattern used to prefill step 1 from auth user data
- [[concepts/pydantic-type-coercion]] — The GPA empty-string coercion bug + GPA scale 0–100 correction from step 2
- [[concepts/react-doctor-lint-patterns]] — `useState from prop` warning avoided by using the prefill pattern; orphaned file detection triggered by Step8Notifications.tsx
- [[concepts/auth-loading-state-pattern]] — The `<Loading />` guard that fixed the onboarding flash
- [[concepts/dadata-inn-lookup]] — DaData API integration for automatic company autofill on INN input
- [[concepts/deployment-env-propagation]] — pg_advisory_lock container restart issue discovered during onboarding debugging

## Sources

- [[daily/2026-05-01.md]] — Session (04:22): Course range extended to 1–7, 1st course removed from SelectableGrid, Step6Portfolio deleted, "Магистратура" capitalized; pending: post-completion redirect bug, last notification step removal, employer onboarding + INN field
- [[daily/2026-05-01.md]] — Session (05:00): Step8Notifications.tsx deleted (react-doctor 100/100 restored); employer routing `!user.onboarding` → `/onboarding` fixed; 400 registration error was duplicate email (not a code bug); Recharts width/height=-1 warnings pending
- [[daily/2026-05-01.md]] — Session (08:59): 4 bugs fixed — onboarding flash (Loading guard), INN autofill (DaData API), employer step1 blocked, GPA scale 0–5→0–100; pg_advisory_lock 502 from container rebuild; `docker compose restart backend` preferred over full rebuild
