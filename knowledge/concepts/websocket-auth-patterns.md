---
title: "WebSocket Authentication Patterns"
aliases: [ws-auth, websocket-token-passing, ws-subprotocol-auth]
tags: [security, websocket, authentication, backend, frontend]
sources:
  - "daily/2026-04-16.md"
created: 2026-04-16
updated: 2026-04-16
---

# WebSocket Authentication Patterns

WebSocket connections require authentication but the WebSocket API offers no native header mechanism for tokens. Three approaches were evaluated for Trajectory: URL query parameters, subprotocols, and first-message authentication. The security audit on 2026-04-16 redesigned the Trajectory WebSocket auth flow, moving away from URL query parameters.

## Key Points

- **URL query parameter** (`ws://host/ws?token=xxx`) exposes the token in server access logs, browser history, and proxy logs — rejected as insecure
- **Subprotocol** (`new WebSocket(url, [token])`) passes the token in the `Sec-WebSocket-Protocol` header during the upgrade handshake; server must call `accept(subprotocol=...)` to echo it back
- **First JSON message** approach opens the connection unauthenticated, then sends `{"token": "xxx"}` as the first frame — server validates before processing further messages
- Both subprotocol and first-message approaches were implemented during the session; the final codebase uses one of these (both are valid security improvements over URL params)
- The redesign required changes on both frontend (WebSocket client initialization) and backend (FastAPI WebSocket accept logic)

## Details

The original Trajectory WebSocket implementation passed the JWT token as a URL query parameter. This is the simplest approach to implement but has a critical security flaw: the full URL including the token appears in server access logs (nginx, uvicorn), browser history, and any intermediate proxy or CDN logs. This means the authentication token is persisted in plaintext across multiple systems with different retention policies, expanding the attack surface for token theft.

The subprotocol approach uses the WebSocket handshake's built-in `Sec-WebSocket-Protocol` mechanism. The client specifies the token as a subprotocol during connection (`new WebSocket(url, [token])`), and the server reads it from the handshake headers. The server must echo the subprotocol back in its accept response (`await websocket.accept(subprotocol=token)`) per the WebSocket specification — failure to echo causes the browser to close the connection. This approach keeps the token out of the URL but places it in HTTP headers, which some server configurations may also log. The first-message approach avoids header logging entirely by sending the token as application-level data after the connection is established, but introduces a brief window where the connection is unauthenticated.

The 2026-04-16 sessions evaluated both alternatives. One session documented the move to subprotocol auth, noting it avoids exposure in server logs and browser history. Another session documented the move to first-message auth, noting that subprotocol values can still appear in some server log configurations. Both approaches are substantial improvements over URL query parameters. The key architectural lesson is that WebSocket authentication is a design decision with tradeoffs at the intersection of security, logging infrastructure, and implementation complexity.

## Related Concepts

- [[concepts/trajectory-security-audit]] - The security audit that triggered this redesign
- [[concepts/sandbox-hardening]] - Another security hardening measure from the same audit session
- [[concepts/sql-like-injection-prevention]] - Another input validation fix from the same audit
- [[concepts/livekit-livestream-channels]] - LiveKit uses its own token-based auth for media streams, separate from the chat WebSocket

## Sources

- [[daily/2026-04-16.md]] - Session (21:13): WebSocket token passing redesigned from URL query param; both subprotocol and first-message approaches documented across two session captures
