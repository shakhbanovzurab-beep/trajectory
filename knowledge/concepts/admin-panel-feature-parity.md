---
title: "Admin Panel Feature Parity"
aliases: [admin-channels-parity, admin-panel-alignment]
tags: [admin, frontend, architecture, feature-parity]
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# Admin Panel Feature Parity

The Trajectory admin panel's channel view (`AdminChannels.tsx`) must mirror all capabilities available in the client-side channel view (`Channels.tsx`). As of 2026-04-14, significant feature gaps exist — the admin panel lacks several interactive components that are available to end users.

## Key Points

- `AdminChannels.tsx` is missing: PollCard, LocationCard, MediaViewer, Live Stream, PollCreateModal, LocationPickerModal, voice/video message recording
- All features from the client-side `Channels.tsx` must be duplicated in the admin panel
- This is a deliberate product decision, not a gradual improvement — full parity is the target
- The feature gap was discovered when investigating why livestream access control was broken
- A full diff between `Channels.tsx` and `AdminChannels.tsx` is needed to identify all discrepancies

## Details

The Trajectory application has two separate channel interfaces: the user-facing `Channels.tsx` for regular users (job seekers) and the admin-facing `AdminChannels.tsx` for company administrators. These were developed at different times and have diverged in functionality. The user-facing view accumulated interactive features (polls, location sharing, media viewing, livestreaming, voice/video recording) that were never ported to the admin view.

The missing components fall into several categories. Interactive message types (PollCard, LocationCard) affect how messages are rendered — without them, the admin panel shows raw data or broken placeholders instead of interactive widgets. Media capabilities (MediaViewer, voice/video recording) affect what content admins can create and view. Modal dialogs (PollCreateModal, LocationPickerModal) affect what actions admins can initiate. The livestream feature is both a rendering concern (showing the live banner) and an action concern (starting/stopping streams).

The parity requirement means that future feature additions to `Channels.tsx` should be simultaneously added to `AdminChannels.tsx`, or ideally the shared components should be extracted to prevent divergence. The current approach of maintaining two separate implementations of the same UI is a maintenance burden that will compound over time.

## Related Concepts

- [[concepts/livekit-livestream-channels]] - One of the features missing from the admin panel
- [[concepts/livestream-access-control]] - The access control gap that triggered the parity audit
- [[concepts/channel-admin-system]] - Per-channel admin management added to the admin panel as part of parity work
- [[concepts/component-extraction-closure-pitfalls]] - Extracting shared components between the two views may encounter the same closure issues seen during virtualization work

## Sources

- [[daily/2026-04-14.md]] - Session (09:37): User requested full feature parity between Channels.tsx and AdminChannels.tsx; specific missing components identified
- [[daily/2026-04-14.md]] - Session (14:05): ChannelAdminPanel component added to AdminChannels.tsx for channel admin management; initial Crown button UI rejected, pivoting to user menu approach
