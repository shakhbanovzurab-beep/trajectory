---
title: "Channel Admin System"
aliases: [channel-admins, per-channel-admin, channel-admin-table]
tags: [backend, frontend, permissions, channels, architecture]
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# Channel Admin System

Trajectory implements a per-channel admin system allowing specific users to be granted admin privileges on individual channels. This was built to resolve the livestream access control gap where the global `is_admin` flag had no assignment UI. The system includes a dedicated `channel_admins` database table, CRUD API endpoints, a helper function for permission checks, and frontend components for both admin panel management and candidate-side access control.

## Key Points

- `channel_admins` DB table with `(channel_id, user_id)` unique constraint — per-channel, not global
- `_is_channel_admin()` helper in `channel_features.py` uses OR logic: global `is_admin` OR channel-specific admin
- CRUD endpoints in `admin.py` for listing, adding, and removing channel admins
- Frontend `isChannelAdmin` check on the candidate side gates livestream start/end — re-fetched on three-dot menu open to avoid stale cache
- Global `is_admin` checks remain for moderation bypass (line 954) and admin_only channel access (line 2142) in Channels.tsx

## Details

The channel admin system was designed as a middle ground between the existing global `is_admin` flag and a full role-based permission system. The global flag was too coarse — it controlled everything from moderation to channel access to livestreaming, and critically had no UI for assignment. A full RBAC system (owner, moderator, member) was considered but deemed premature. The per-channel admin approach solves the immediate problem (who can start livestreams in a given channel) without overengineering the permission model.

The backend implementation centers on the `channel_admins` table defined in `db_ddl.py`, with columns for `channel_id` and `user_id` and a unique constraint preventing duplicate assignments. The `_is_channel_admin(channel_id, user_id)` helper in `channel_features.py` checks both the global `is_admin` flag and the `channel_admins` table using OR logic, ensuring that global admins retain their privileges while channel-specific admins gain targeted access. CRUD endpoints in `admin.py` allow the admin panel to manage channel admin assignments.

The initial frontend UI placed a Crown button in the chat header that opened a `ChannelAdminPanel` modal in `AdminChannels.tsx`. This approach was rejected by the user — the preferred UX is to add a "Назначить админом канала" (Assign as channel admin) option in the user action menu, positioned after "Заблокировать" (Block), with a subsequent channel selection dialog. This UI pivot means the `ChannelAdminPanel` component may need removal or rework. The candidate-side `Channels.tsx` checks `isChannelAdmin` to conditionally show the livestream start button, replacing the previous `is_admin`-only check.

A runtime bug was discovered in Session (18:05): the `isChannelAdmin` status on the candidate side was fetched once on channel load and never re-fetched, so admin assignments made via the admin panel were invisible until a page reload. The fix re-fetches `isChannelAdmin` when the user opens the three-dot menu — a lightweight single GET at the point of interaction, requiring no WebSocket events or polling infrastructure. This pattern of cross-panel state staleness is documented in [[concepts/cross-panel-state-invalidation]].

A notable finding during implementation: pre-existing TypeScript errors in `Channels.tsx` related to `setCp` scope (useEffect in ChannelLayout referencing ChatArea's state setter) and pre-existing python-doctor deductions (E402 in admin_shop.py, admin.py >990 lines) were not introduced by the channel admin changes. Three `setState` calls in `useEffect` were consolidated into a single `useReducer`-style state object to satisfy react-doctor.

## Related Concepts

- [[concepts/livestream-access-control]] - The access control gap that motivated the channel admin system
- [[concepts/admin-panel-feature-parity]] - The admin panel where channel admin management UI lives
- [[concepts/livekit-livestream-channels]] - Livestream start/end now accepts channel admins
- [[concepts/react-doctor-lint-patterns]] - useReducer consolidation applied during implementation
- [[concepts/cross-panel-state-invalidation]] - Stale isChannelAdmin cache debugged and fixed with re-fetch on menu open

## Sources

- [[daily/2026-04-14.md]] - Session (14:05): Full implementation of channel admin system — DB table, CRUD endpoints, _is_channel_admin() helper, frontend components, UI pivot from Crown button to user menu option
- [[daily/2026-04-14.md]] - Session (18:05): Discovered and fixed stale isChannelAdmin cache — re-fetch on menu open
