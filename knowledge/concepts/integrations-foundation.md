---
title: "Bigtech-Grade Integrations Foundation"
aliases: [integrations-system, 5-phase-integrations, calendar-conferencing-notifications, employer-integrations]
tags: [backend, integrations, oauth, calendar, conferencing, notifications, compliance, architecture]
sources:
  - "daily/2026-04-24.md"
created: 2026-04-24
updated: 2026-04-24
---

# Bigtech-Grade Integrations Foundation

A comprehensive 5-phase integration system was designed, implemented, and deployed to Trajectory on 2026-04-24. The system provides enterprise-grade external service integrations: OAuth account linking, calendar synchronization, video conferencing, notification delivery, and compliance/audit infrastructure. The implementation spanned 147 files across the `feat/integrations-foundation` branch and was merged directly to `main`.

## Key Points

- **Phase 1 (OAuth):** Unified OAuth framework with providers for Google, Microsoft, Yandex, and GitHub; tokens encrypted via Fernet (`KMS_KEK_B64`)
- **Phase 2 (Calendar Sync):** Calendar integration for interview scheduling; `CalendarIntegration.oauth_account_id` wiring still pending
- **Phase 3 (Conferencing):** Video conferencing integration (Zoom Marketplace credentials required); interview workflow service with schedule/cancel
- **Phase 4 (Notifications):** Multi-channel notification delivery via Mailgun; UI for notification channel management still pending
- **Phase 5 (Compliance):** Feature flags, audit logging, DSR/GDPR data subject request handling, frontend integration hub, operational runbooks
- Deployed as 147-file merge (commits 71d2855 + d7f7dd8) with 10 Docker containers including a new `arq-worker` with 9 task functions

## Details

The integrations foundation was built as a branch (`feat/integrations-foundation`) and merged to `main` in a single merge commit after the user gave the "Принято" command. The system introduces several new backend services and infrastructure components.

The OAuth framework extends the existing provider pattern (originally built for GitHub LMS integration) into a general-purpose system for employer-facing integrations. Google, Microsoft, and Yandex OAuth providers join the existing GitHub provider, each implementing the same `OAuthProvider` interface. All tokens are encrypted at rest via Fernet (see [[concepts/oauth-token-encryption]]). The framework handles the full OAuth lifecycle: authorization URL generation, code exchange, token refresh, revocation, and user info retrieval.

The calendar and conferencing phases target the interview workflow: employers can sync interview schedules with their Google/Microsoft/Yandex calendars and create video conferencing rooms automatically. The `interview_workflow_service` orchestrates the schedule/cancel flow, but HTTP endpoints for this service are still pending implementation. The Zoom integration requires Zoom Marketplace app credentials that have not yet been obtained.

The notification phase adds Mailgun as an email delivery provider, with the architecture supporting future providers (SendGrid, SES). Notification channels (email, in-app, push) are configurable per employer, but the frontend UI for channel management is not yet built.

Phase 5 adds cross-cutting infrastructure: feature flags for gradual rollout, an audit log for compliance-relevant actions, and DSR (Data Subject Request) handling for GDPR compliance. The frontend integration hub provides a unified UI for managing connected accounts and integration settings.

The deployment introduced a new `arq-worker` container running 9 background task functions, handling async operations like calendar sync, notification delivery, and audit log processing. The arq worker runs as a separate process alongside the existing web server and scheduler containers.

## Remaining Work

Several items require follow-up before the integrations are fully operational:

- **OAuth credentials:** Google Cloud Console, Microsoft Entra, Yandex OAuth, and Zoom Marketplace app credentials must be obtained and configured
- **Domain verification:** `x-trajectory.ru` must be verified in Google Search Console and Azure Custom Domains
- **Alembic migrations:** `alembic upgrade head` must be run on production (up to migration `f5e6f7a8b9c0`)
- **Environment variables:** `GOOGLE_OAUTH_*`, `MICROSOFT_OAUTH_*`, `YANDEX_OAUTH_*`, `MAILGUN_*`, `KMS_KEK_B64` must be added to production `.env`
- **Pending implementation:** CalendarIntegration.oauth_account_id wiring, HTTP endpoints for interview_workflow_service, notification channel UI
- **Google consent screen verification:** 4-6 week timeline for Google OAuth consent screen review

## Related Concepts

- [[concepts/oauth-token-encryption]] - Fernet encryption for all OAuth tokens stored by the integrations system
- [[concepts/github-oauth-provider]] - The first OAuth provider, whose pattern was generalized into the integrations framework
- [[concepts/trajectory-security-audit]] - Security patterns (secrets in env vars, fail-fast on missing config) applied throughout the integrations
- [[concepts/deployment-env-propagation]] - Deployment issues encountered when env vars and migrations were missing

## Sources

- [[daily/2026-04-24.md]] - Session (22:20): 5-phase integrations system completed and merged to main; 147 files, 10 containers, arq-worker with 9 functions; remaining work listed for OAuth credentials, domain verification, migrations, and pending implementations
