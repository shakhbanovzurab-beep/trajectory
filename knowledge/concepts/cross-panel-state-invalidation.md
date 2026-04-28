---
title: "Cross-Panel State Invalidation"
aliases: [stale-admin-state, cross-panel-cache, admin-candidate-sync]
tags: [frontend, debugging, architecture, state-management, caching]
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# Cross-Panel State Invalidation

When an administrative action in one panel (e.g., the admin dashboard) changes state that affects another panel's UI (e.g., the candidate-side channel view), the affected panel must detect and reflect the change. In Trajectory, assigning a user as channel admin via the admin panel did not update the candidate-side `isChannelAdmin` check because it was fetched once on channel load and never re-fetched, making the livestream start button invisible despite correct backend state.

## Key Points

- `isChannelAdmin` was fetched once on channel load and cached in component state — admin assignment via admin panel never triggered a re-fetch on the candidate side
- The backend endpoint `/api/channels/{slug}/is-channel-admin` was confirmed working correctly via direct testing — DB had the correct entry, query returned `True`
- The bug was in the frontend caching layer, not in the backend logic — the full data flow (DB → backend endpoint → frontend fetch → component render) had to be verified end-to-end
- Fix: re-fetch `isChannelAdmin` on three-dot menu open rather than on load, WebSocket event, or polling — a lightweight single GET at the point of interaction
- The `.catch(() => {})` anti-pattern on API calls silently swallows errors, making debugging auth/routing issues significantly harder

## Details

The Trajectory architecture has two separate frontend applications that interact with the same backend state: the admin panel (`AdminChannels.tsx`) and the candidate-side channel view (`Channels.tsx`). When an admin assigns a user as a channel admin through the admin panel, that change is persisted to the `channel_admins` database table immediately. However, the candidate-side `Channels.tsx` had already fetched the `isChannelAdmin` status when the channel was loaded, and had no mechanism to detect that the status had changed. The user saw no "Live-efir" option in the three-dot menu because the component was rendering based on stale state.

The debugging process demonstrated an important methodology: when a feature appears non-functional, the entire data flow must be verified layer by layer. In this case, the backend was confirmed correct first (direct API call returned the expected result), which narrowed the problem to the frontend. The frontend was fetching the status correctly on initial load, but never again — the cached value became stale as soon as an admin action changed the underlying state. Three alternative re-fetch strategies were considered: (1) WebSocket events broadcasting admin changes, (2) periodic polling, (3) re-fetch on interaction. Option (3) was chosen — re-fetching `isChannelAdmin` when the user opens the three-dot menu — because it requires no additional infrastructure (no WebSocket event type, no polling interval), executes at exactly the moment the user needs the information, and is a single lightweight GET request.

A secondary finding was that `.catch(() => {})` patterns on API calls (empty catch blocks that swallow errors) made the initial debugging harder. When the `isChannelAdmin` fetch silently failed due to a routing issue during early testing, the empty catch block suppressed the error, producing no console output and no user-visible feedback. This anti-pattern should be avoided in favor of at minimum logging the error, or better, surfacing it to the user.

## Related Concepts

- [[concepts/channel-admin-system]] - The channel admin system whose state was not properly invalidated on the candidate side
- [[concepts/livestream-access-control]] - The livestream access control flow that exposed the stale state bug
- [[concepts/livekit-livestream-channels]] - The livestream feature that was inaccessible due to the stale `isChannelAdmin` cache

## Sources

- [[daily/2026-04-14.md]] - Session (18:05): Debugged isChannelAdmin stale state; confirmed backend correct, identified frontend caching as root cause; fixed with re-fetch on menu open; discovered .catch(() => {}) anti-pattern
