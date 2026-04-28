---
title: "React Query Mutation Cache Invalidation"
aliases: [mutation-invalidation, query-mutation-missing-invalidation, tanstack-query-invalidation]
tags: [react, react-query, state-management, frontend, caching]
sources:
  - "daily/2026-04-15.md"
created: 2026-04-15
updated: 2026-04-15
---

# React Query Mutation Cache Invalidation

React Query (TanStack Query) mutations that modify server state must explicitly invalidate related queries to keep the frontend cache consistent. The `query-mutation-missing-invalidation` warning from react-doctor flags mutations that call the API but do not call `queryClient.invalidateQueries()` for the affected query keys, leaving stale data in the cache.

## Key Points

- 17 `query-mutation-missing-invalidation` warnings were found across ~13 files in the Trajectory frontend on 2026-04-15
- Each warning indicates a `useMutation` that modifies backend state without invalidating the corresponding `useQuery` cache
- The fix for each case is adding `onSuccess: () => queryClient.invalidateQueries({ queryKey: [...] })` to the mutation options
- This is distinct from the cross-panel invalidation problem (which involves two separate apps) — this is within a single app where the mutation and query share the same `queryClient`
- react-doctor enforces this pattern as part of the 100/100 score requirement

## Details

TanStack Query maintains an in-memory cache of server state, keyed by query keys (typically arrays like `["channels", channelId]`). When a mutation (POST, PUT, PATCH, DELETE) modifies the underlying data, the cached query results become stale. Without explicit invalidation, the UI continues showing the pre-mutation data until the query's `staleTime` expires or the user navigates away and back. For mutations that the user expects to have immediate visible effect (e.g., creating a message, updating a profile, deleting an item), this staleness manifests as a bug — the user performs an action but sees no change.

The standard pattern is to add `onSuccess` or `onSettled` callbacks to the `useMutation` configuration that call `queryClient.invalidateQueries()` with the relevant query keys. For optimistic updates (showing the result before the server confirms), `onMutate` sets the expected value and `onError` rolls it back, but invalidation in `onSettled` is still needed to reconcile with the actual server state.

In the Trajectory codebase, 17 mutations across approximately 13 files were missing this invalidation step. These were spread across multiple features — channels, direct messages, shop, admin panel — indicating a systematic pattern rather than an isolated oversight. The bulk fix involved auditing each mutation to identify which query keys it affects and adding the appropriate `invalidateQueries` call. This is closely related to the cross-panel state invalidation concept (see [[concepts/cross-panel-state-invalidation]]), though that concept addresses a harder problem where two separate frontend applications share backend state but not a `queryClient`.

## Related Concepts

- [[concepts/cross-panel-state-invalidation]] - The multi-panel variant of the same problem — mutation in one app, stale cache in another
- [[concepts/react-doctor-lint-patterns]] - The lint rule (`query-mutation-missing-invalidation`) that detects this pattern

## Sources

- [[daily/2026-04-15.md]] - Session (12:31): 17 query-mutation-missing-invalidation warnings fixed across ~13 files as part of react-doctor 100/100 score restoration
