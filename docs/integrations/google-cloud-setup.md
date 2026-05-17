# Google Cloud — Trajectory OAuth app

## 1. Create the project
1. https://console.cloud.google.com → **New Project** → name `Trajectory Production`.
2. **APIs & Services → Library** → enable `Google Calendar API`.

## 2. OAuth consent screen
1. **APIs & Services → OAuth consent screen** → user type **External**.
2. App name `Trajectory`, support email `support@x-trajectory.ru`.
3. Authorized domains: `x-trajectory.ru`.
4. Scopes — add:
   - `openid`, `email`, `profile`
   - `https://www.googleapis.com/auth/calendar.events`
   - `https://www.googleapis.com/auth/calendar.readonly`
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
5. Test users (until verification): up to 100 real emails we control.

## 3. OAuth client
**Credentials → Create credentials → OAuth client ID → Web application.**

- Authorized redirect URI:
  `https://x-trajectory.ru/api/integrations/oauth/google/callback`
- Authorized JavaScript origins: `https://x-trajectory.ru`

Copy Client ID / Client secret into `.env`:

```bash
GOOGLE_OAUTH_CLIENT_ID=...
GOOGLE_OAUTH_CLIENT_SECRET=...
GOOGLE_OAUTH_REDIRECT_URI=https://x-trajectory.ru/api/integrations/oauth/google/callback
```

## 4. Verification

Submit the app for verification when test users saturate. Google needs:

- A demo video of the full OAuth flow with each requested scope.
- Homepage + privacy policy links that resolve from `x-trajectory.ru`.
- Domain-verified ownership (DNS TXT via Search Console).

Typical turnaround: **4–6 weeks**. Keep the Testing-mode deployment running
for paid customers while review is in flight.

## 5. Quota & push channels

- Per-user quota: 500 requests / 100 seconds. Trajectory's `rate_limiter` is
  preconfigured at capacity=550, refill=5/s.
- Watch channels expire after 7 days — `renew_watch_channels_cron` (Phase 3)
  renews when <30 min remain.

## 6. Revocation

Users can revoke from https://myaccount.google.com/permissions.
`integrations_oauth` receives a 401 on the next API call and flips the
account to `status='expired'`; the frontend shows a "Reconnect" badge.
