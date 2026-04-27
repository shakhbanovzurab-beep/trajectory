# Secrets management

## Current state

- `backend/.env` and `frontend/.env` are **ignored by git** (see `.gitignore`).
- `git log -- backend/.env frontend/.env` is **empty** — the files never
  existed in a commit, so there is nothing to scrub from history.
- Secrets live only on deploy hosts (provisioned manually) and in local
  dev checkouts.

Nothing urgent is leaked. What follows is the standing procedure for
**handling** a future leak and for onboarding new contributors.

## Onboarding / fresh checkout

1. `cp backend/.env.example backend/.env` and fill in real values.
2. `cp frontend/.env.example frontend/.env` if you need Sentry/Telegram.
3. Never commit either file.

## Rotation runbook (when a key is suspected leaked)

The order matters: revoke first, then regenerate, then redeploy. Doing
it in the other order leaves a window where old pods keep writing to
the rotated key.

### 1. JWT_SECRET_KEY
1. Generate a new 32-byte secret:
   `python -c 'import secrets; print(secrets.token_urlsafe(48))'`.
2. Set it in the deploy env and restart backend pods.
3. All existing access tokens become invalid immediately. Refresh tokens
   also fail (they're signed with the old key) — users re-login on next
   request. For a less disruptive rollout, support both old and new
   signing keys for 30 min (not implemented — document as follow-up).

### 2. Database password
1. `ALTER USER shakhbanov WITH PASSWORD 'new-secret';` via psql.
2. Update `DATABASE_URL` in deploy env + restart backend.
3. Verify `/api/health/ready` is 200 before taking traffic.

### 3. T-Bank / payment secrets
1. Rotate `TBANK_TERMINAL_KEY` + `TBANK_SECRET_KEY` via T-Bank dashboard.
2. Update env; restart.
3. Webhook signature verification uses `TBANK_SECRET_KEY` — in-flight
   webhooks signed with the old key will fail. Pause payment traffic
   during the rotation window.

### 4. S3 credentials
1. Create a new `S3_ACCESS_KEY` / `S3_SECRET_KEY` pair on Timeweb.
2. Redeploy with the new pair.
3. After a cutover window (≥ 10 min for cache_service presigned URLs to
   expire), **delete** the old key pair.

### 5. OpenAI / DeepSeek / HH tokens
1. Revoke on the provider's dashboard.
2. Create a new token; update env; restart.
3. No in-flight session impact — these are server-to-server and each
   request independently authenticates.

### 6. SMTP / Telegram / LiveKit / VAPID / Timeweb
Same pattern: revoke → regenerate → update env → restart.

## If a secret WAS committed to git

Use `git filter-repo` (not the deprecated `filter-branch`):

```bash
git filter-repo --path backend/.env --invert-paths --force
git push --force-with-lease origin main
```

**Before force-pushing:**
- Announce to the team; mirrors / forks / PRs break.
- Rotate every credential that appeared in the file. Rewriting history
  does not help you — the old blob is cached on every clone that
  existed before the rewrite, and has been on GitHub's CDN for hours.
- File a security incident and track every secret that was exposed.

## Detection (nice-to-have)

Add a pre-commit hook to block accidental commits:

```yaml
- repo: https://github.com/gitleaks/gitleaks
  rev: v8.18.2
  hooks:
    - id: gitleaks
```

Not wired today — follow-up task.
