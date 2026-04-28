---
title: "LiveKit Live Stream for Channels"
aliases: [livestream, live-stream, livekit-channels, live-efir]
tags: [livekit, streaming, channels, realtime, webrtc]
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# LiveKit Live Stream for Channels

Trajectory channels support live streaming via LiveKit, allowing channel administrators to broadcast audio/video to all channel members in real time. The feature was implemented across both backend (FastAPI service) and frontend (React components) layers on 2026-04-14.

## Key Points

- The livestream flow: admin opens channel menu (three-dot) -> selects "Live-efir" -> configures stream settings -> goes live
- Viewers receive a WebSocket notification when a stream starts, see a green banner at the top of the channel, and can click "Join" to watch
- Backend implementation includes a dedicated `livekit_service.py` service module
- Frontend components are located in `frontend/src/components/channels/livestream/`
- Access control resolved: per-channel admin system (`channel_admins` table) replaces the global `is_admin` gate; `isChannelAdmin` re-fetched on menu open
- LiveStreamPanel is being moved to a modal overlay instead of rendering inline above chat rules

## Details

The live streaming architecture follows a pub-sub model: one publisher (the stream host) broadcasts to multiple subscribers (viewers) through LiveKit's media infrastructure. The backend `livekit_service.py` handles room creation, token generation, and stream state management. The frontend livestream components manage the publisher and subscriber UIs, including stream setup, the live indicator banner, and the viewer experience.

The user experience is split into two roles. The host (currently restricted to users with `is_admin` flag) accesses the stream through the channel's context menu, configures their camera/microphone, and starts broadcasting. Viewers are notified via the existing WebSocket infrastructure — the same connection used for chat messages — and see a green status bar at the top of the channel indicating an active stream. Clicking the bar opens the stream viewer.

The access control issue originally identified — the `is_admin` flag having no assignment UI — was resolved by implementing a per-channel admin system (see [[concepts/channel-admin-system]]). The livestream start button now checks `isChannelAdmin`, which queries both the global `is_admin` flag and the `channel_admins` table. A stale cache bug was subsequently found and fixed: `isChannelAdmin` is now re-fetched when the user opens the three-dot menu (see [[concepts/cross-panel-state-invalidation]]).

The user requested that the LiveStreamPanel render in a modal overlay dialog rather than inline above the chat rules section. This decision was made because the inline placement disrupted the channel layout and pushed chat content down, creating a jarring visual shift when a stream started or ended.

## Related Concepts

- [[concepts/livestream-access-control]] - The access control problem preventing practical use of the livestream feature
- [[concepts/admin-panel-feature-parity]] - Livestream is one of the features that must be mirrored in the admin panel
- [[concepts/channel-admin-system]] - Per-channel admin system that resolved the access control gap
- [[concepts/cross-panel-state-invalidation]] - Stale cache bug that blocked livestream access after admin assignment

## Sources

- [[daily/2026-04-14.md]] - Session (09:37): Full livestream implementation completed, flow documented, access control issue discovered
- [[daily/2026-04-14.md]] - Session (18:05): Access control resolved via channel admin re-fetch; LiveStreamPanel moved to modal overlay
