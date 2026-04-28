---
title: "Bulk Operation Scalability"
aliases: [batch-parsing-scalability, bulk-url-processing]
tags: [performance, ux, backend, frontend, scalability]
sources:
  - "daily/2026-04-14.md"
created: 2026-04-14
updated: 2026-04-14
---

# Bulk Operation Scalability

When processing large batches of items (e.g., 100+ URLs for product scraping), standard HTTP request timeouts and frontend UX patterns break down. The Trajectory shop parser encountered this when users submitted 143 URLs for batch parsing, requiring explicit timeout increases and revealing the need for progress feedback.

## Key Points

- The default frontend HTTP timeout was insufficient for processing 100+ URLs sequentially — increased to 3 minutes
- With 143 URLs, total parsing time reaches 5-10 minutes with no user feedback beyond a loading spinner
- The Pydantic `max_length` on the URL list was 20, raised to 500 to accommodate real-world batch sizes
- **Resolved:** SSE streaming was implemented in Session (13:20), providing per-URL progress feedback with a progress bar
- General principle: any operation that can exceed 30 seconds needs explicit timeout configuration and progress feedback

## Details

The Trajectory shop parser allows administrators to paste a list of product URLs for batch metadata extraction. The original implementation assumed small batches (max 20 URLs), but real usage involved importing entire publisher catalogs — 143 URLs in the first reported case. This exposed three scaling issues at different layers of the stack.

At the validation layer, Pydantic's `max_length=20` constraint on the URL list silently rejected large batches with a 422 error. At the network layer, the frontend's default HTTP timeout (likely 30-60 seconds from Axios defaults) caused the request to fail before the backend finished processing. At the UX layer, even after fixing timeouts, users had no indication of progress during a 5-10 minute processing window — just a spinner with no feedback on how many URLs had been processed or how many remained.

The immediate fixes addressed validation (raising the limit to 500) and timeouts (extending the frontend timeout to 3 minutes). The UX problem was subsequently resolved by implementing SSE (Server-Sent Events) streaming in Session (13:20) on the same day. The parser now streams results per-URL, with the frontend displaying a progress bar and counter. This approach was chosen over WebSocket updates or background job polling because SSE is simpler to implement (unidirectional server-to-client), requires no additional infrastructure (no WebSocket server or job queue), and maps naturally to the sequential URL processing model. See [[concepts/sse-streaming-parser]] for implementation details.

This pattern generalizes beyond the shop parser: any feature that processes a variable number of items should consider the upper bound of batch sizes and whether the processing time will exceed reasonable HTTP timeout defaults (typically 30-60 seconds).

## Related Concepts

- [[concepts/shop-parser-architecture]] - The parser service where bulk processing issues were discovered
- [[concepts/pydantic-422-error-handling]] - The validation error that first signaled the batch size mismatch
- [[concepts/sse-streaming-parser]] - The SSE solution that resolved the progress feedback gap

## Sources

- [[daily/2026-04-14.md]] - Session (10:41): 143-URL batch parsing exposed timeout, validation limit, and UX feedback gaps; timeout raised to 3 minutes, URL limit raised to 500
- [[daily/2026-04-14.md]] - Session (13:20): SSE streaming implemented as the solution to the progress feedback problem
