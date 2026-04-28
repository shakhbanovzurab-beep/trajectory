---
title: "Connection: Virtualization and Memoization"
connects:
  - "concepts/message-list-virtualization"
  - "concepts/component-extraction-closure-pitfalls"
sources:
  - "daily/2026-04-13.md"
created: 2026-04-13
updated: 2026-04-13
---

# Connection: Virtualization and Memoization

## The Connection

DOM virtualization (rendering only visible items) and component memoization (`React.memo` + `useCallback`) are co-dependent in React chat UIs. Virtualization libraries like react-virtuoso mount and unmount components as the user scrolls, making unnecessary re-renders far more expensive than in a static list. Without memoization, every scroll event that triggers a state change re-renders all visible message bubbles, defeating the performance gains of virtualization.

## Key Insight

Virtualization alone is insufficient — it reduces the number of DOM nodes but does not prevent re-renders of the visible ones. In the Trajectory implementation, wrapping `MessageBubble` and `DMMessageBubble` in `React.memo` and stabilizing callback props with `useCallback` was essential to prevent the virtualized list from re-rendering every visible item on each state change. However, `React.memo` requires components to be defined at module scope (not inline), which forces component extraction and introduces the closure pitfall where parent-scope variables become inaccessible.

## Evidence

During the 2026-04-13 implementation session, integrating react-virtuoso into `Channels.tsx` and `DirectMessages.tsx` required three linked changes: (1) adding `GroupedVirtuoso` for windowed rendering, (2) wrapping message components in `React.memo`, and (3) extracting `DMMessageBubble` from an inline function to module scope, which revealed a pre-existing closure bug where `setCs` was accessed from the parent scope. The chain — virtualization requires memoization, memoization requires extraction, extraction breaks closures — is a recurring pattern in React performance work.

## Related Concepts

- [[concepts/message-list-virtualization]]
- [[concepts/component-extraction-closure-pitfalls]]
- [[concepts/chat-performance-optimization-plan]]
