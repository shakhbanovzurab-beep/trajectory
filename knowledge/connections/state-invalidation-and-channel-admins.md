---
title: "Connection: Cross-Panel State Invalidation and Channel Admin System"
connects:
  - "concepts/cross-panel-state-invalidation"
  - "concepts/channel-admin-system"
  - "concepts/livestream-access-control"
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# Connection: Cross-Panel State Invalidation and Channel Admin System

## The Connection

The channel admin system was implemented to solve the livestream access control gap, but implementing the backend and admin panel UI was only half the solution. The candidate-side frontend cached `isChannelAdmin` once on channel load, meaning the admin assignment had no effect until the user reloaded the page. The cross-panel state invalidation pattern was the missing piece that made the channel admin system actually functional end-to-end.

## Key Insight

Building a multi-panel permission system requires thinking beyond CRUD — the data flow from admin action to user-visible effect must be explicitly designed. The channel admin system's CRUD endpoints worked correctly in isolation, and the candidate-side `isChannelAdmin` check worked correctly in isolation, but the system failed as a whole because no invalidation bridge connected the two. This is a general pattern: any feature where Panel A's actions affect Panel B's UI must include an explicit mechanism for Panel B to discover the change. The mechanism can be as simple as a re-fetch at the right interaction point, but it cannot be omitted.

## Evidence

Session (14:05) on 2026-04-14 built the complete channel admin system: database table, CRUD API, `_is_channel_admin()` helper, and frontend components. Session (18:05) on the same day discovered that the system didn't work end-to-end — a user assigned as channel admin via the admin panel could not start a livestream because the candidate-side `isChannelAdmin` was stale. The fix (re-fetching on three-dot menu open) was trivial, but the bug required tracing the full data flow (DB → backend endpoint → frontend fetch → component render) to diagnose. The `.catch(() => {})` pattern on the API call further obscured the issue by silently swallowing errors.

## Related Concepts

- [[concepts/cross-panel-state-invalidation]]
- [[concepts/channel-admin-system]]
- [[concepts/livestream-access-control]]
- [[connections/admin-parity-and-access-control]]
