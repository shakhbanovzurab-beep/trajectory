---
title: "Flutter Migration Planning"
aliases: [flutter-port, trajectory-flutter, mobile-app-migration]
tags: [flutter, mobile, architecture, planning]
sources:
  - "daily/2026-04-13.md"
created: 2026-04-13
updated: 2026-04-13
---

# Flutter Migration Planning

A feasibility analysis and architectural plan for porting the Trajectory web application (React + FastAPI) to Flutter, targeting Android, iOS, and Desktop platforms. The backend API remains unchanged; only the frontend is rebuilt in Dart/Flutter.

## Key Points

- The existing React frontend (Tailwind + Radix UI) contains all design specifications in code, enabling accurate visual reproduction in Flutter without separate design files
- Recommended iterative porting order: project structure + API layer → chats → shop → jobs → video calls
- Proposed Flutter architecture: Riverpod or Bloc for state management, GoRouter for navigation, Dio for HTTP client
- Admin panel deprioritized for mobile — recommended to keep as web-only due to low mobile usage value
- API client can be auto-generated from FastAPI's OpenAPI schema, reducing manual integration work

## Details

The analysis evaluated each Trajectory module for porting complexity. The messaging system (channels and direct messages) represents the highest-value, moderate-complexity target for a proof of concept — it exercises real-time communication (WebSocket), media handling, and the core UI patterns that other modules share. The shop module is a secondary target with straightforward CRUD patterns. Video calls (WebRTC) represent the highest complexity due to platform-specific native integrations.

The key architectural advantage is that Trajectory's backend is a standalone FastAPI service with a clean REST API. Flutter's Dio HTTP client can consume the same endpoints without backend changes. Authentication tokens, WebSocket connections for real-time messaging, and S3 media URLs all transfer directly to the mobile context. The primary engineering challenge is rebuilding the UI layer: converting Tailwind utility classes and Radix UI component patterns into Flutter's widget tree with Material/Cupertino design language.

The iterative approach starts with scaffolding the Flutter project and generating a typed API client from FastAPI's auto-generated OpenAPI spec. This API-first step validates the integration layer before investing in UI work. Each subsequent module (chats, shop, jobs) is ported independently, allowing the mobile app to ship incrementally with a growing feature set rather than waiting for full parity.

As of 2026-04-13, no implementation has begun — the user has not yet given the go-ahead to start. The decision on which module to tackle first for a proof of concept is pending.

## Related Concepts

- [[concepts/chat-performance-optimization-plan]] - The chat module, identified as the first porting candidate, is undergoing backend performance optimization that will also benefit the Flutter client
- [[concepts/message-list-virtualization]] - Flutter has its own virtualization via ListView.builder; the same windowing principle applies but implementation differs entirely from react-virtuoso

## Sources

- [[daily/2026-04-13.md]] - Session (22:55): Feasibility analysis of Flutter migration, module-by-module complexity assessment, architectural decisions (Riverpod/Bloc + GoRouter + Dio), iterative porting strategy proposed
