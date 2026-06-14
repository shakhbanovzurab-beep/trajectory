---
title: "iOS PWA Push Notification Toggle Resilience Pattern"
aliases: [ios-push-toggle, settings-push-toggle, web-push-pwa-ios, notification-toggle-silent-failure, pwa-notifications-error-surface]
tags: [frontend, ios, pwa, notifications, error-handling, debugging, patterns]
sources:
  - "daily/2026-06-14.md"
created: 2026-06-14
updated: 2026-06-14
---

# iOS PWA Push Notification Toggle Resilience Pattern

The browser Push Notification API on iOS Safari is a minefield of platform-specific quirks: `window.Notification` is `undefined` in a regular Safari tab, Web Push only works in standalone PWA mode (Home Screen install) since iOS 16.4, previously-denied permissions are not re-promptable, and ServiceWorker registration can quietly desync from the actual push subscription state. When a Trajectory user on iPhone 12+ reported that the Settings push toggle "did nothing," the right move was **not** to blind-fix the unreproducible iOS 17/18 bug, but to make the toggle physically incapable of failing silently — wrap the entire flow in try/catch, surface `err?.message` to an in-app toast, feature-detect every API touch, and sync the initial toggle state with the *actual* `PushManager` subscription via `useEffect` rather than trusting last-known local state. Shipped on 2026-06-14 (commit `5da021a`).

## Key Points

- **Entire handler wrapped in try/catch** — `Notification.requestPermission()` outside try/catch was the original bug: any `ReferenceError` (e.g., `Notification` undefined in non-PWA Safari) killed the handler with no UI feedback
- **Surface real `err?.message` to toast** — the user/dev gets the actual cause (`Notification is not defined`, `PushManager is not defined`, `Permission denied`, etc.) instead of a generic "что-то пошло не так"
- **Feature-detect every API touch** — explicit guards for `'Notification' in window`, `'serviceWorker' in navigator`, `'PushManager' in window` before any call, with a specific toast message per missing capability
- **Sync initial state via useEffect** — query the actual `registration.pushManager.getSubscription()` on mount instead of reading the local persisted toggle state, because the persisted state can drift (user uninstalled PWA, cleared site data, OS revoked permission)
- **Did not attempt to fix the unreproducible iOS 17/18 bug** — without exact error text from the affected device, "fixing" the toggle blind would mean either no-op edits or introducing a new bug; the resilience pass at least guarantees the next user sees a real error message that can drive a targeted second fix

## Details

The bug report had the diagnostic shape of "works on one iOS version, silently fails on another" — iPhone 8 on iOS 16.25 (PWA) handled the toggle correctly; iPhone 12+ on iOS 17/18 (also PWA) saw the toggle do nothing visible. No error, no toast, no console (and on iOS Safari, no console access from the user). The natural instinct is to read the iOS release notes, find the API change, and patch the specific edge case. The problem is that without the actual error text from the failing device, there's nothing to anchor the fix to — guessing produces either a no-op or a new bug. The better leverage is to change the system so that the *next* failure produces enough signal to fix it targetedly.

The original Settings.tsx push-toggle handler had `Notification.requestPermission()` called at the top of the click handler, outside any try/catch. On a device where `window.Notification` is `undefined` (regular Safari tab on iOS, some PWA modes after permission denial, some niche browsers), this throws `ReferenceError: Notification is not defined` synchronously. The error propagates up, React catches it but does nothing visible (no error boundary on this handler), and the user sees the toggle visually flip back with no feedback. The fix has four parts: (1) wrap the entire flow including the API check itself, (2) feature-detect each API before touching it so the error message identifies the missing capability, (3) catch and toast `err?.message` so any future failure produces actionable signal, (4) on component mount, query the actual `PushManager` subscription state and use it to initialize the toggle, so the visible state always reflects reality rather than stale persisted state.

The fourth piece is subtle but matters. Without the `useEffect` sync, the toggle could be visually "on" while the actual push subscription is gone (e.g., user revoked permission in iOS Settings → Safari → Notifications, or cleared site data). Clicking the toggle to "turn off" something that's already off produces no visible change, and clicking again to "turn on" hits the same broken path. With the sync, the toggle always shows the true state at mount, and any divergence between the toggle and reality is corrected before the user interacts. This is the same family of pattern as [[concepts/auth-loading-state-pattern]] — render based on the *actual* async-resolved state, not the optimistic local state.

The general principle this captures: when a bug is unreproducible on the developer's hardware, don't ship a speculative fix. Ship resilience that converts the next occurrence from a silent failure into an actionable error report. The cost is low (a few lines of try/catch + a toast), and the next user with the bug gives you the data point you need.

## Related Concepts

- [[concepts/auth-loading-state-pattern]] — Same family of "render based on actual async-resolved state, not optimistic local state"; here applied to push subscription rather than auth user
- [[concepts/pydantic-422-error-handling]] — Same family of "surface the real error message instead of generic toast"; the frontend silent-failure anti-pattern (`.catch(() => {})`) shows up in different forms across the codebase
- [[concepts/cross-panel-state-invalidation]] — Adjacent: a UI control whose displayed state diverges from reality because nothing re-syncs after external state changes; the `useEffect`-on-mount sync here is the same re-sync-on-interaction principle applied to component mount
- [[concepts/react-doctor-lint-patterns]] — The `.catch(() => {})` anti-pattern that hides errors is explicitly something the resilience pass exists to prevent

## Sources

- [[daily/2026-06-14.md]] — Session (08:54): user reported Settings push toggle works on iPhone 8 (iOS 16.25 PWA) but does nothing on iPhone 12+ (iOS 17/18 PWA, friend's device); without exact error text from the failing device, fixed the silent-failure mode instead — wrapped entire flow in try/catch, surfaced `err?.message` in toast, added feature-detection for `Notification`/`serviceWorker`/`PushManager`, synced initial toggle state with `registration.pushManager.getSubscription()` via useEffect; commit `5da021a` pushed to both `origin` and `gitlab`; friend asked to reproduce on Home Screen PWA and send exact toast error text for the targeted second fix
