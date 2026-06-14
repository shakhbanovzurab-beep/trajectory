---
title: "DM WebSocket Peer Identity and Broadcast Helper"
aliases: [dm-peer-identity, broadcast-new-dm-helper, ws-peer-name-avatar, pendingVacancy-chip, python-doctor-large-file-extraction]
tags: [backend, websocket, direct-messages, python, frontend, react, python-doctor, refactoring]
sources:
  - "daily/2026-06-13.md"
created: 2026-06-13
updated: 2026-06-13
---

# DM WebSocket Peer Identity and Broadcast Helper

When a backend API handles multiple DM send paths (text, voice, file) each of which must broadcast a `new_dm` WebSocket event, the broadcast block inevitably duplicates. The correct fix is to extract a `_broadcast_new_dm` helper — not only for DRYness, but because beyond 1000 lines `python-doctor` triggers a `structure/large-file` violation. The helper also removes the natural pressure to skimp on the event payload: once the broadcast logic lives in one place, adding `peer_name` and `peer_avatar` to the payload is a single change that covers all paths simultaneously. The frontend then reliably knows who the DM is from/to even when the chat was opened via a profile link with no local cached state.

## Key Points

- `python-doctor` fires `structure/large-file` at exactly 1000 lines; extracting a `_broadcast_new_dm` helper reduced `backend/app/api/dms.py` from >1000 lines to 983, resolving the violation
- The `new_dm` WS event payload must include `peer_name` and `peer_avatar`; without them, when the user opens a DM via a profile link (empty local conversation state), the frontend has no way to show the peer's name or avatar in the chat header
- The WS echo branch (where the sender also receives the event) must use server-provided `peer_name`/`peer_avatar`, not look them up from React state — React state is empty when the DM page was opened cold from a profile link
- `pendingVacancy` state was wired in the DM composer but the JSX never rendered the vacancy chip UI element — the feature appeared broken at the surface despite backend support existing
- Use `tsc --noEmit` for frontend type-checking on this project; `npx react-doctor` is not installed (see [[concepts/react-doctor-not-installed-demo]])

## Details

The DM handler in `backend/app/api/dms.py` grew organically as text, voice, and file DM types were added. Each branch independently called `manager.broadcast(...)` with a `new_dm` payload, which meant the same event-shape was assembled three times. When the file crossed 1000 lines, `python-doctor` emitted a `structure/large-file` violation — a lint-level block because CLAUDE.md requires 100/100 on all categories with no suppressions for structure checks.

The extraction to `_broadcast_new_dm(sender, recipient, message_data)` was mechanical: pull the shared broadcast block into a function, call it from each path. The reduction from >1000 to 983 lines was enough to clear the violation. The more important benefit was that adding `peer_name` and `peer_avatar` to the event payload was now a single-line change in one place instead of three simultaneous edits to stay in sync.

The peer identity fields are essential for the "cold open" case. When a user clicks a hire button or a profile link, they're routed to `/dm/USER_ID` with no pre-loaded conversation state. The frontend WebSocket handler receives a `new_dm` echo event (the server sends every DM event back to the sender as well). If the event doesn't carry `peer_name`/`peer_avatar`, the echo handler tries to read the peer's name from React state — which is `null` because the page was opened from a profile link, not from the DM list. The fix is for the WS handler's own-echo branch to use `event.peer_name` and `event.peer_avatar` directly from the server payload instead of deriving them from local state.

The `pendingVacancy` chip is a separate surface-level gap: a DM composer feature where the user can attach a vacancy card before sending. The state variable `pendingVacancy` existed and could be set, but the JSX for the chip (showing the vacancy title with a dismiss button) was never rendered in the composer component. The feature worked at the API level but was invisible in the UI.

Pre-existing TypeScript errors in `MeetingRoom`, `EmployerCalendar`, and `Login.tsx:444` (`import.meta.env` shape) appeared in `tsc --noEmit` output but are not regressions — they existed before this session's changes. The rule is to verify the new files/changes are clean, not to fix unrelated pre-existing errors in the same pass.

## Related Concepts

- [[concepts/react-doctor-not-installed-demo]] — Why `npx react-doctor` can't be used for validation; `tsc --noEmit` + `npm run lint` are the correct substitutes
- [[concepts/python-doctor-cc-helper-extraction]] — Adjacent python-doctor rule (CC<15 per function); this article covers the `structure/large-file` rule (≤1000 lines); both resolve by extracting helpers rather than suppressing
- [[concepts/component-extraction-closure-pitfalls]] — Extracting React components breaks closures; extracting backend functions (like `_broadcast_new_dm`) has no analogous risk in Python because there are no closure-based state reads

## Sources

- [[daily/2026-06-13.md]] — Session (23:07): extracted `_broadcast_new_dm` helper in `dms.py`, reduced file to 983 lines, added `peer_name`/`peer_avatar` to `new_dm` WS event, fixed vacancy chip rendering, validated with `tsc --noEmit`
