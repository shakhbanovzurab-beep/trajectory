# Azure AD (Microsoft Entra) — Trajectory app

## 1. App registration

Portal → **Entra ID → App registrations → New registration**.

- Name: `Trajectory`
- Supported account types: **Accounts in any organizational directory and
  personal Microsoft accounts** (endpoint `common`).
- Redirect URI (Web): `https://x-trajectory.ru/api/integrations/oauth/microsoft/callback`

## 2. Certificates & secrets
- **New client secret** → expiry 24 months. Record the value immediately —
  the portal never shows it again.

## 3. API permissions (Delegated, Microsoft Graph)
- `User.Read`
- `Calendars.ReadWrite`
- `MailboxSettings.Read`
- `OnlineMeetings.ReadWrite`
- `offline_access`

Grant admin consent for tenants that require it. For public (`common`)
usage, each user consents individually.

## 4. `.env`

```bash
MICROSOFT_OAUTH_CLIENT_ID=...
MICROSOFT_OAUTH_CLIENT_SECRET=...
MICROSOFT_OAUTH_TENANT=common
MICROSOFT_OAUTH_REDIRECT_URI=https://x-trajectory.ru/api/integrations/oauth/microsoft/callback
```

## 5. Teams OnlineMeetings caveat

Some tenants lock `OnlineMeetings.ReadWrite` behind an **Application Access
Policy**. When we get 403 on `/me/onlineMeetings`, the dispatcher falls
back to a Teams join link embedded in a Calendar event. To unlock, an org
admin runs (PowerShell, Teams module):

```powershell
New-CsApplicationAccessPolicy -Identity Trajectory-Bot \
  -AppIds "<TRAJECTORY_APP_ID>" \
  -Description "Allow Trajectory to create meetings"
Grant-CsApplicationAccessPolicy -PolicyName Trajectory-Bot -Global
```

## 6. Subscription lifetime

Microsoft Graph subscriptions max out at **4230 min (~70 h)**.
`renew_watch_channels_cron` (Phase 3) renews 30 minutes before expiry.
