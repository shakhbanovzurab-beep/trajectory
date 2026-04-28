# Zoom Marketplace — Trajectory app

Two paths — pick once per deployment:

## Internal use (single account)

1. https://marketplace.zoom.us → **Build App → Server-to-Server OAuth**.
2. Scopes: `meeting:write:admin`, `user:read:admin`.
3. Activate. Copy Account ID + Client ID + Client Secret.
4. Trajectory stores the S2S token under `oauth_accounts(provider='zoom')` with
   `external_account_id = <account_id>`. Refresh is transparent.

## External distribution (per-customer install)

1. **Build App → OAuth (User-level).**
2. Scopes: `meeting:write`, `user:read`.
3. Redirect URL: `https://trajectory.tech/api/integrations/oauth/zoom/callback`.
4. Activate & submit for publication (7–21 days).

## `.env`

```bash
ZOOM_CLIENT_ID=...
ZOOM_CLIENT_SECRET=...
ZOOM_REDIRECT_URI=https://trajectory.tech/api/integrations/oauth/zoom/callback
```

## Rate limits

Zoom enforces `Rate Limit Label` per endpoint — `/users/me/meetings` is
`Medium` (≈ 10/s burst). Heavy scheduling windows should pace through the
ARQ queue, not direct API calls.
