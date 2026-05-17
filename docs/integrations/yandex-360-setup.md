# Yandex — Passport OAuth, CalDAV, Telemost

Three surfaces, one vendor. Only Passport is public OAuth; Calendar and
Telemost need extra setup per tenant.

## 1. Passport OAuth (identity + Telemost token)

1. https://oauth.yandex.ru → **Зарегистрировать приложение**.
2. Platform: **Web service**.
3. Callback URI: `https://x-trajectory.ru/api/integrations/oauth/yandex/callback`
4. Permissions: `login:email`, `login:info`.

```bash
YANDEX_OAUTH_CLIENT_ID=...
YANDEX_OAUTH_CLIENT_SECRET=...
YANDEX_OAUTH_REDIRECT_URI=https://x-trajectory.ru/api/integrations/oauth/yandex/callback
```

## 2. Calendar — CalDAV with an app password

Yandex Calendar has no public OAuth for events. Users generate an
app-password at https://id.yandex.ru/security/app-passwords → **Календарь
и почта по протоколу CalDAV**, then paste username + password into the
Trajectory CalDAV form. We store the password Fernet-encrypted via
`crypto_service`.

CalDAV endpoint: `https://caldav.yandex.ru/`.

## 3. Telemost — Yandex 360 Business Admin API

Only Yandex 360 Business tenants can provision meetings via the Admin API.
For everyone else, dispatcher falls back to Google Meet / Zoom / LiveKit.

- Admin → `admin-api.yandex.ru/apps` → **Создать приложение**.
- Scopes: `telemost-api:conferences.create`, `telemost-api:conferences.delete`.
- Callback: `https://x-trajectory.ru/api/integrations/oauth/yandex/callback`.
- The conferencing dispatcher looks for a Yandex OAuth account under the
  employer's user; no additional env needed.
