---
title: "Current-User IDOR-Safe Endpoint Pattern"
aliases: [resume-delete-pattern, current-user-only-endpoint, idor-safe-delete, depends-get-current-user]
tags: [backend, security, fastapi, patterns, authorization]
sources:
  - "daily/2026-05-30.md"
created: 2026-06-03
updated: 2026-06-03
---

# Current-User IDOR-Safe Endpoint Pattern

Endpoints that modify or delete resources belonging to the authenticated user should accept **no resource identifier in the path or body** — they should resolve the target solely from the `user` returned by `Depends(get_current_user)`. This eliminates Insecure Direct Object Reference (IDOR) by construction: there is no parameter an attacker could substitute to act on another user's resource. The `DELETE /api/auth/resume` endpoint added on 2026-05-30 uses this pattern.

## Key Points

- Endpoint signature carries only `user = Depends(get_current_user)` — no `user_id`, `resume_id`, or similar identifier
- The handler operates exclusively on the `user` object: e.g., `user.resume_url = None` then `session.commit()`
- Because there is no identifier to manipulate, IDOR is impossible — the auth dependency *is* the authorization
- This pattern fits resources with a 1:1 relationship to the user (resume, avatar, profile preferences, single-bound integration)
- Resources with 1:N relationships to the user (multiple files, multiple sessions) still need IDs but should pair them with an ownership check inside the handler

## Details

IDOR is the classic web vulnerability where a server accepts a resource identifier and acts on it without verifying that the authenticated user owns the resource. The mitigation usually requires an explicit ownership check: load the object by ID, compare `obj.user_id == current_user.id`, reject if mismatched. This works but introduces a check that can be forgotten, especially in fast-moving feature work.

The IDOR-safe variant sidesteps the check entirely by removing the identifier. `DELETE /api/auth/resume` does not take a resume ID — there is exactly one resume per user, and the endpoint resolves it through the user object that the auth dependency already authenticated. The full authorization story collapses into the single line `Depends(get_current_user)`. There is no attacker-controlled input that points at a resource, so no ownership check is needed. The same shape applies to many "my profile" style operations: deleting an avatar, clearing notification preferences, disconnecting a single-bound OAuth account.

The pattern has a clear boundary. It only works for resources where the user owns at most one — anything that admits multiple instances (multiple resume drafts, multiple GitHub repos linked to one student, multiple files in a folder) must reintroduce an identifier and pair it with an ownership check. The OAuth account linkage in [[concepts/github-oauth-provider]] is single-bound per provider per user and could use this pattern for revoke endpoints; the LMS git repos in [[concepts/lms-git-task-github-migration]] are 1:N (one per step) and must validate ownership explicitly.

A related practical point from the 2026-05-30 commit: frontend filter additions that reuse existing backend query parameters (e.g., adding a `source=employer` filter that flows through an already-parameterized SQLAlchemy comparison) are safe by construction for the same reason — the filter values are not pointers to other users' rows, and the backend was already scoping queries by the authenticated user.

## Related Concepts

- [[concepts/trajectory-security-audit]] — General security hardening principles; IDOR was one of the vulnerability classes considered; the pattern here is a structural prevention rather than a runtime check
- [[concepts/github-oauth-provider]] — OAuth revoke endpoints are another candidate for the same pattern (one linked GitHub account per user)
- [[concepts/sqlalchemy-postgresql-type-mapping]] — Owner-scoped queries depend on correct column types (UUIDs) for the user-resource relationship to work safely

## Sources

- [[daily/2026-05-30.md]] — Session (18:16): New `DELETE /api/auth/resume` endpoint added; guarded with `Depends(get_current_user)` and operating only on the `user` object (no path/body identifier) to avoid IDOR; also noted that frontend filter additions (e.g., `source=employer`) are safe when they reuse existing parameterized backend filters
