# Trajectory Integrations — Operator's Guide

This directory is the single entry point for operating the integrations
stack built in the `feat/integrations-foundation` track. Each document is
action-oriented: what to click, what env var to set, when to page someone.

| Guide | Purpose |
|---|---|
| [`google-cloud-setup.md`](./google-cloud-setup.md) | Register the Google OAuth app (Calendar + Meet). |
| [`azure-ad-setup.md`](./azure-ad-setup.md) | Microsoft identity app (Calendar + Teams). |
| [`zoom-app-setup.md`](./zoom-app-setup.md) | Zoom meeting provisioning. |
| [`yandex-360-setup.md`](./yandex-360-setup.md) | Yandex Passport + CalDAV + Telemost. |
| [`mailgun-setup.md`](./mailgun-setup.md) | Transactional email deliverability. |
| [`secrets-rotation.md`](./secrets-rotation.md) | KEK + OAuth client_secret rotation. |
| [`runbook.md`](./runbook.md) | Incident runbook (quota, expired subs, DLQ). |

All OAuth apps share one redirect pattern:
`https://trajectory.tech/api/integrations/oauth/{provider}/callback`. The
`{provider}` slug (`google`, `microsoft`, `yandex`, `zoom`) matches the
provider keys registered in `app/services/oauth_service.py`.
