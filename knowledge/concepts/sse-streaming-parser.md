---
title: "SSE Streaming for Parser"
aliases: [server-sent-events-parser, sse-progress, streaming-parse-results]
tags: [backend, frontend, sse, streaming, architecture, shop]
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# SSE Streaming for Parser

The Trajectory shop parser was refactored from a batch HTTP response to Server-Sent Events (SSE) streaming, allowing results to be delivered to the frontend incrementally as each URL is processed. This replaced the previous pattern where the client waited for all URLs to finish before receiving any data, providing real-time progress feedback for large batches (100+ URLs).

## Key Points

- Results stream per-URL via SSE — each parsed product is sent as an event as soon as it's ready
- The frontend displays a progress bar and counter showing completed/total URLs during parsing
- SSE uses `fetch` + `ReadableStream` on the frontend, not `EventSource`, because standard `fetch` does not natively parse SSE format
- This directly solves the UX problem identified in [[concepts/bulk-operation-scalability]] — users no longer face a 5-10 minute spinner with no feedback
- The parser frontend state was refactored to `useReducer` to accommodate the streaming updates while maintaining react-doctor 100/100

## Details

The original parser implementation collected all results server-side and returned them in a single JSON response. For small batches (5-10 URLs), this was acceptable. For large batches (143+ URLs), the client waited minutes with no feedback, and HTTP timeouts could kill the request before completion. SSE solves both problems: each result arrives immediately, and the connection stays open as a streaming response without timeout concerns.

On the backend, the SSE endpoint processes URLs sequentially and yields each result as a `data:` event in the SSE protocol format. Each event contains the parsed product metadata (title, author, price, ISBN, etc.) for one URL, along with progress information (current index, total count). On error, the event contains the URL and error details, allowing the frontend to display per-URL success/failure status.

On the frontend (`AdminShopParser.tsx`), the SSE stream is consumed using `fetch` with `ReadableStream` rather than the browser's native `EventSource` API. This choice was made because `EventSource` only supports GET requests and has limited header control, while the parser needs to POST a list of URLs. The stream reader parses incoming chunks, splits by SSE delimiters, and dispatches each parsed result to the `useReducer` state manager. The progress bar updates with each dispatched event, giving users real-time visibility into the parsing process.

The `useReducer` refactor was motivated by two factors: the streaming pattern requires multiple state fields to update atomically (results list, progress counter, error list, loading state), and react-doctor flags components with 5+ `useState` calls. The reducer centralizes all state transitions, making the streaming logic easier to follow and maintaining the 100/100 lint score.

## Related Concepts

- [[concepts/shop-parser-architecture]] - The parser service that was refactored to use SSE
- [[concepts/bulk-operation-scalability]] - The scalability problem that SSE was designed to solve
- [[concepts/react-doctor-lint-patterns]] - useReducer pattern used to maintain lint compliance during the SSE refactor

## Sources

- [[daily/2026-04-14.md]] - Session (13:20): Parser refactored from batch response to SSE streaming with progress bar, useReducer state management, and fetch + ReadableStream on frontend
