---
title: "Side-Jobs (Подработки) Module"
aliases: [side-jobs, подработки, kanban-side-jobs, digital-handshake]
tags: [backend, frontend, feature, employer, student, jobs]
sources:
  - "daily/2026-05-01.md"
created: 2026-05-01
updated: 2026-05-01
---

# Side-Jobs (Подработки) Module

The Trajectory side-jobs module (`/side-jobs`) allows employers to post short-term or part-time work offers (подработки) to specific students or to the entire student pool. The feature was already implemented in the backend and frontend but was not accessible — it was missing from the sidebar navigation. Activation on 2026-05-01 revealed UUID and INET type mismatches in the SQLAlchemy models that caused 500 errors, which were fixed before the module went live.

## Key Points

- Module existed in the codebase (backend endpoints, frontend pages) but was not linked in the employer or student sidebars — activation required only adding the nav item and fixing model type bugs
- **Open mode:** `student_id` is optional; side-jobs with `open=True` are visible to all students (PUBLISHED state), not just a designated recipient
- **Specific mode:** `student_id` is set to a particular student; the job is visible only to that student
- Form has a toggle: "Конкретному студенту" / "Всем студентам" — student search extracted to a separate component (>200 lines would violate python-doctor zen limit)
- **Digital handshake:** a separate entity modeling mutual agreement/confirmation between employer and student on a side-job; being upgraded to RFC-compliant НЭП (ФЗ-63 Non-Qualified Electronic Signature)
- Two 500 bugs fixed at activation: UUID columns typed as `String` → `postgresql.UUID(as_uuid=False)`; `ip` column typed as `String` → `postgresql.INET`
- **Third 500 bug (Session 18:17):** SQLAlchemy `INET` column returned `IPv4Address` object, not `str`; Pydantic `HandshakeOut.ip: str | None` rejected it — fixed with `field_validator('ip', mode='before')` coercing to `str`

## Details

The side-jobs module implements a lightweight job-posting flow distinct from the main vacancy/application pipeline. Vacancies are formal positions with full application workflows; side-jobs are ad-hoc work offers with a simpler lifecycle — post, match, handshake, complete. The "digital handshake" feature (`/handshake` endpoint) records mutual agreement: both employer and student explicitly confirm participation, creating a binding record.

The open-mode design addresses a practical need: employers often want to offer a task to whoever is available and qualified rather than a specific named student. With `open=True` and `student_id=None`, the side-job appears to all students in the PUBLISHED state. Students can express interest, and the employer selects from interested parties. With `open=False` and a specific `student_id`, the job is directed — only that student sees it.

The form's student-selector was extracted into a separate component due to the python-doctor zen rule requiring functions to stay under 200 lines (actually the frontend equivalent: react-doctor component line limit). Inlining the student search (filtering, pagination, and selection state) within the main form component would have pushed it over the limit.

### Activation Bugs Fixed

Two type mismatch bugs were discovered when the module was activated. Both produced 500 Internal Server Error responses because SQLAlchemy's ORM silently accepted the incorrect `String` type declarations but the PostgreSQL driver rejected the type adapter at query time.

**Bug 1 — UUID columns as String:** The `SideJob` model's `id`, `employer_id`, and `student_id` columns were declared as `Column(String)`. PostgreSQL stores these as `uuid` type. Fixed with `Column(postgresql.UUID(as_uuid=False), ...)`. See [[concepts/sqlalchemy-postgresql-type-mapping]] for the general pattern.

**Bug 2 — INET column as String:** The `DigitalHandshake` model's `ip` column was declared as `Column(String)`. PostgreSQL stores client IP addresses as `inet` type. Fixed with `Column(postgresql.INET, nullable=True)`.

After fixing the type issues and adding the nav items, the module was accessible at `/side-jobs` for employers and students. Container rebuild order was controlled to avoid OOM: containers rebuilt one at a time rather than all at once.

### API Client Bug

`sideJobApi.ts` was initially written with axios-style `.get()` calls, which failed because Trajectory's `api` object is a plain fetch wrapper. Fixed by rewriting to match the `employerApi.ts` pattern. See [[concepts/trajectory-api-client-pattern]] for the project-wide convention.

### НЭП Digital Signature (Session 18:17)

After the employer bulk editing UI shipped, the handshake feature was upgraded to implement Неквалифицированная Электронная Подпись (НЭП) per Russian ФЗ-63. The IP+timestamp approach originally used was deemed non-serious; the НЭП tier (RSA-PSS + SHA-256, server-held keypair per employer, OTP email confirmation) provides cryptographic signing legally valid for civil transactions without requiring hardware tokens. The implementation was cut off mid-session — see [[concepts/nep-digital-signature]] for full architecture and outstanding work.

## Related Concepts

- [[concepts/sqlalchemy-postgresql-type-mapping]] — UUID and INET column type mismatches discovered and fixed during module activation; also the IPv4Address Pydantic coercion issue from Session (18:17)
- [[concepts/trajectory-api-client-pattern]] — The fetch-based `api` object pattern that `sideJobApi.ts` must follow
- [[concepts/deployment-env-propagation]] — Container rebuild strategy (one at a time to avoid OOM) applied during activation
- [[concepts/react-doctor-lint-patterns]] — Line-limit constraint drove student-selector component extraction
- [[concepts/nep-digital-signature]] — The НЭП digital signature architecture planned for the handshake feature

## Sources

- [[daily/2026-05-01.md]] — Session (15:38): Side-jobs module activated — added to sidebar nav; fixed UUID/INET type mismatches causing 500s on `/side-jobs` and `/handshake`; rewrote `sideJobApi.ts` from axios-style to native fetch; open-mode design (student_id optional, PUBLISHED visible to all); student selector extracted to separate component; containers rebuilt one at a time
- [[daily/2026-05-01.md]] — Session (18:17): Employer bulk editing UI shipped; handshake endpoint 500 fixed (IPv4Address coercion via field_validator); НЭП digital signature architecture decided (RSA-PSS + SHA-256, OTP email confirmation, ФЗ-63 compliant); implementation cut off mid-stream
