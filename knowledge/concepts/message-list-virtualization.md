---
title: "Message List Virtualization"
aliases: [chat-virtualization, react-virtuoso-chat]
tags: [frontend, performance, react, virtualization]
sources:
  - "daily/2026-04-13.md"
created: 2026-04-13
updated: 2026-04-13
---

# Message List Virtualization

The Trajectory chat frontend uses `react-virtuoso` (`GroupedVirtuoso`) in both `Channels.tsx` and `DirectMessages.tsx` to render only ~20-30 visible messages instead of the full message history. This was implemented as Phase 3 of the chat performance optimization plan, replacing the previous approach where all loaded messages were rendered as DOM nodes.

## Key Points

- `GroupedVirtuoso` from react-virtuoso handles windowed rendering with reverse scrolling (newest messages at bottom)
- `React.memo` wraps both `MessageBubble` and `DMMessageBubble` to prevent re-renders when the virtualized list scrolls
- All callback props are stabilized with `useCallback` to avoid invalidating memoized components
- `DMMessageBubble` was extracted from an inline function to module scope for memo compatibility, revealing a closure bug with `setCs`
- Video elements use `preload="none"` instead of `preload="metadata"` to reduce bandwidth on initial load

## Details

The implementation uses `GroupedVirtuoso` rather than the basic `Virtuoso` component because Trajectory messages are grouped by date. GroupedVirtuoso handles group headers (date separators) natively while still providing windowed rendering. Only approximately 20-30 messages are in the DOM at any time, compared to the previous approach where all loaded messages (potentially 1000+) occupied DOM nodes simultaneously.

A critical implementation detail is that virtualization alone is insufficient without memoization. React-virtuoso mounts and unmounts item components as the user scrolls, and any state change in the parent triggers re-renders of all currently visible items. Wrapping message bubble components in `React.memo` and stabilizing their props with `useCallback` ensures that visible items only re-render when their own data changes, not on every parent state update.

Extracting `DMMessageBubble` from an inline function to a standalone module-scope component (required for `React.memo`) broke the closure binding to `setCs` (the media carousel state setter). The fix replaced the direct closure reference with an explicit `onMediaOpen` callback prop. A similar pre-existing bug was found in `Channels.tsx` where a `.map()` callback was missing the index parameter `i`. These issues highlight the risks of component extraction — see [[concepts/component-extraction-closure-pitfalls]].

The in-memory message cache in `chatCache.ts` should be capped at approximately 500 messages per channel to prevent unbounded memory growth. When a user scrolls beyond the cache, messages are re-fetched from the API, which is fast thanks to the database indexes in Phase 1.

## Related Concepts

- [[concepts/chat-performance-optimization-plan]] - This is Phase 3 of the optimization plan
- [[concepts/database-indexing-chat-tables]] - Backend indexing ensures re-fetched messages (after cache eviction) are still fast
- [[concepts/component-extraction-closure-pitfalls]] - Closure bugs encountered during component extraction for React.memo
- [[connections/virtualization-and-memoization]] - Why virtualization requires memoization to be effective

## Sources

- [[daily/2026-04-13.md]] - Performance audit identified the bottleneck; implementation session added GroupedVirtuoso, React.memo, useCallback, and fixed closure bugs in both Channels.tsx and DirectMessages.tsx
