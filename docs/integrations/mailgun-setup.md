# Mailgun (EU region) — transactional email

We default to Mailgun EU because it operates without VPN from Russia and
complies with residency expectations for EU customers. SMTP stays as the
fallback so a fresh deploy still sends activation emails.

## 1. Domain

1. https://app.eu.mailgun.com → **Sending → Domains → Add New Domain**.
2. Domain: `mg.x-trajectory.ru` (sub-domain, never the apex).
3. Add DNS records to Trajectory's zone:
   - `TXT mg.x-trajectory.ru "v=spf1 include:mailgun.org ~all"`
   - `TXT mg._domainkey.x-trajectory.ru <DKIM key from Mailgun>`
   - `MX mg.x-trajectory.ru 10 mxa.eu.mailgun.org`
   - `MX mg.x-trajectory.ru 10 mxb.eu.mailgun.org`

4. Wait for Mailgun's verification tick.

## 2. `.env`

```bash
MAILGUN_API_KEY=key-...
MAILGUN_DOMAIN=mg.x-trajectory.ru
MAILGUN_REGION=eu
MAILGUN_WEBHOOK_SIGNING_KEY=...
DEFAULT_FROM_EMAIL=no-reply@mg.x-trajectory.ru
```

## 3. Webhooks (open/click tracking)

Route tracking events to `https://x-trajectory.ru/api/integrations/mailgun/
events` (added in a follow-up PR — for now we keep the signing key in env
so we can verify on arrival).

## 4. Rate and deliverability

- Free plan: 5 000 emails/month; Flex plan for bursts.
- Keep bounce rate < 5 %. Mailgun auto-suspends on > 5 % bounces in 24h.
- Use `X-Mailgun-Tag: interview,reminder` headers to segment in the console.
