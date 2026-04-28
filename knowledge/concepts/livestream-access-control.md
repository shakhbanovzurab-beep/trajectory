---
title: "Livestream Access Control"
aliases: [stream-access-control, is-admin-livestream]
tags: [access-control, permissions, livestream, architecture]
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# Livestream Access Control

The Trajectory livestream feature originally gated the "Start stream" action behind the global `is_admin` flag, but no UI existed to assign this flag. This was resolved by implementing a per-channel admin system — a `channel_admins` table with CRUD endpoints and a `_is_channel_admin()` helper that checks global admin OR channel-specific admin status.

## Key Points

- The "Live-efir" button in Channels.tsx was originally conditionally rendered based on global `is_admin`
- **Resolved:** A per-channel admin system (`channel_admins` table) now provides granular admin assignment per channel
- `_is_channel_admin()` uses OR logic: global `is_admin` OR entry in `channel_admins` table for the specific channel
- The admin assignment UI is still in progress — initial Crown button approach was rejected; user prefers "Назначить админом" in the user action menu after "Заблокировать"
- A stale frontend cache bug was discovered: `isChannelAdmin` was fetched once on channel load and never re-fetched — fixed by re-fetching on three-dot menu open
- Global `is_admin` checks remain for moderation bypass and admin_only channel access (separate from livestream)

## Details

The access control problem highlighted a broader pattern in the Trajectory architecture: the client-side chat (`Channels.tsx`) had capabilities that assumed admin infrastructure existed, but the admin panel (`AdminChannels.tsx`) had not kept pace with feature development. The global `is_admin` flag existed in the channel membership model but lacked a management interface.

Several alternative approaches were considered during Session (09:37). The simplest would be to make the channel creator automatically the admin. A more flexible approach would introduce roles (owner, moderator, member) with granular permissions. The chosen solution in Session (14:05) was a middle ground: a dedicated `channel_admins` table with `(channel_id, user_id)` unique constraint, allowing per-channel admin assignment without a full RBAC system. The `_is_channel_admin()` helper in `channel_features.py` preserves backward compatibility by accepting both global admins and channel-specific admins via OR logic.

The UI for admin assignment went through an iteration. The first approach placed a Crown button in the chat header opening a `ChannelAdminPanel` modal — the user rejected this as too prominent and disconnected from the user context. The preferred approach places the admin assignment option in the user action menu (after "Заблокировать"/Block), followed by a channel selection dialog. This UI work remains incomplete as of 2026-04-14.

The issue also surfaces a general principle: features that depend on administrative actions must have corresponding admin UI, or the feature is effectively disabled. This dependency between the user-facing feature and the admin tooling was not caught during development because the livestream implementation and the admin panel were developed independently.

Even after the backend was correctly implemented, a frontend caching bug prevented the feature from working in Session (18:05). The `isChannelAdmin` status was fetched once when the channel loaded, and never re-fetched — meaning admin assignments made via the admin panel were invisible on the candidate side until a full page reload. The backend endpoint `/api/channels/{slug}/is-channel-admin` was confirmed correct via direct testing, narrowing the bug to the frontend caching layer. The fix was to re-fetch `isChannelAdmin` when the user opens the three-dot menu, ensuring the status is always current at the moment the user needs it. See [[concepts/cross-panel-state-invalidation]] for the broader pattern.

## Related Concepts

- [[concepts/livekit-livestream-channels]] - The livestream feature that exposed this access control gap
- [[concepts/admin-panel-feature-parity]] - The broader effort to align admin panel capabilities with client-side features
- [[concepts/channel-admin-system]] - The per-channel admin system implemented to resolve this gap
- [[concepts/cross-panel-state-invalidation]] - The stale frontend cache bug that blocked livestream access even after backend was correct

## Sources

- [[daily/2026-04-14.md]] - Session (09:37): Discovered that is_admin has no assignment UI, making livestream inaccessible; decided to rethink access control mechanism
- [[daily/2026-04-14.md]] - Session (14:05): Implemented channel_admins table, CRUD endpoints, _is_channel_admin() helper; UI approach pivoted from Crown button to user menu option
- [[daily/2026-04-14.md]] - Session (18:05): Debugged stale isChannelAdmin cache; backend confirmed correct, frontend re-fetch on menu open fixed the issue
