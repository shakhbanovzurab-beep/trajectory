---
title: "Connection: Admin Panel Parity and Access Control"
connects:
  - "concepts/admin-panel-feature-parity"
  - "concepts/livestream-access-control"
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# Connection: Admin Panel Parity and Access Control

## The Connection

The admin panel feature gap and the livestream access control problem are symptoms of the same root cause: the admin panel was not developed in lockstep with client-side features. Features were added to the user-facing UI assuming admin infrastructure would follow, but it never did.

## Key Insight

Feature parity is not just about duplicating UI components — it also requires duplicating the management capabilities that those features depend on. The livestream feature requires admin assignment (an admin action), but the admin panel doesn't support admin assignment. Adding the livestream button to `AdminChannels.tsx` without also adding user role management would only partially solve the problem. True parity means the admin panel must support both the feature itself (starting streams) and the administrative actions the feature depends on (assigning who can start streams).

## Evidence

The 2026-04-14 sessions traced the full arc of this dependency. Session (09:37) began with a question about how to start a livestream and revealed two linked gaps: (1) the admin panel can't render or control livestreams (feature parity gap), and (2) the admin panel can't assign the `is_admin` flag that controls who can start livestreams (access control gap). Session (14:05) addressed gap (2) by implementing a per-channel admin system (`channel_admins` table, CRUD endpoints, `_is_channel_admin()` helper), confirming that the access control gap could not be fixed without admin panel changes — the two concerns had to be addressed together.

## Related Concepts

- [[concepts/admin-panel-feature-parity]]
- [[concepts/livestream-access-control]]
- [[concepts/livekit-livestream-channels]]
- [[concepts/channel-admin-system]]
