---
title: "Deployment Environment Propagation Pitfalls"
aliases: [docker-env-vars, alembic-migration-deploy, container-env-missing, deployment-debugging-chain]
tags: [deployment, docker, alembic, debugging, infrastructure]
sources:
  - "daily/2026-04-24.md"
  - "daily/2026-04-25.md"
  - "daily/2026-05-01.md"
created: 2026-04-24
updated: 2026-06-01
---

# Deployment Environment Propagation Pitfalls

On 2026-04-24, three consecutive OAuth callback failures exposed a cascading chain of deployment issues: (1) database migration not applied, (2) encryption key not configured, (3) environment variable not propagated to the Docker container. Each failure produced a generic Internal Server Error, requiring server-side log inspection to diagnose the specific cause.

## Key Points

- **Failure 1:** `oauth_accounts` table did not exist — Alembic migration was not auto-applied during deployment; required manual `alembic upgrade head`
- **Failure 2:** `KMS_KEK_B64` (Fernet encryption key for OAuth tokens) was missing from `.env` — the application attempted to encrypt the token but had no key
- **Failure 3:** `KMS_KEK_B64` was added to `.env` but docker-compose was not configured to propagate it into the container — the variable existed on the host but not inside the running container
- All three failures presented as the same symptom (500 on OAuth callback), making diagnosis slow without structured logging
- **pg_advisory_lock pitfall:** After `docker compose build --no-cache`, the old container may leave a dangling `pg_advisory_lock` that blocks the new container's DB initialization, producing 502 errors. Safer restart: `docker compose restart backend` instead of a full rebuild.
- General lesson: new features requiring new tables + new env vars + new containers need a deployment checklist, not ad-hoc discovery

## Details

The Trajectory deployment uses Docker Compose with multiple containers (web server, scheduler, arq-worker, database, Redis, etc.). When new code is deployed that introduces database schema changes, the Alembic migrations must be explicitly run — they are not auto-applied on container startup. This is a deliberate choice (auto-migration in production is risky), but it means that deploying code that references new tables without first running migrations causes runtime errors when those tables are first accessed.

The first callback failure occurred because the `oauth_accounts` table (created by an Alembic migration in the integrations branch) did not exist in the production database. The OAuth callback handler attempted to INSERT a token record and received a database error. After running `alembic upgrade head` manually, the table was created and the callback progressed further — only to fail at the token encryption step.

The second failure occurred because the Fernet encryption of OAuth tokens requires a `KMS_KEK_B64` environment variable containing the encryption key. This variable was new to the integrations system and had not been added to the production `.env` file. The `cryptography.fernet.Fernet` constructor raised an exception when initialized with `None`, producing another 500 error at a different point in the callback handler.

The third failure was the most subtle: `KMS_KEK_B64` was added to the `.env` file on the host, but the docker-compose configuration did not include it in the `environment:` section or reference it via `env_file:` for the web container. The variable existed on the host filesystem but was invisible inside the container. This required verifying the running container's environment (`docker exec ... env | grep KMS`) to diagnose.

The three-failure chain illustrates a general deployment anti-pattern: features that add new infrastructure dependencies (database tables, environment variables, external service credentials) often fail sequentially in production, with each fix revealing the next missing dependency. A deployment checklist that pre-verifies all dependencies before the first request would collapse three debugging cycles into one.

## pg_advisory_lock Container Restart Issue

On 2026-05-01, a different deployment issue emerged after running `docker compose build --no-cache` during onboarding debugging. The new backend container produced 502 errors immediately after startup. The root cause: the previous container had held a `pg_advisory_lock` during DB initialization, and when the container was killed mid-startup the lock was not released. The new container's initialization routine attempted to acquire the same lock and blocked indefinitely.

The safer restart command is `docker compose restart backend` — this sends SIGTERM to the container, allowing graceful shutdown and lock release, rather than killing the container outright. When a full rebuild is necessary, first gracefully stop the old container (`docker compose stop backend`), wait for it to exit, then rebuild and start the new one. Checking for dangling locks via `SELECT * FROM pg_locks WHERE locktype = 'advisory'` can diagnose the issue without a restart.

## Related Concepts

- [[concepts/oauth-token-encryption]] - The Fernet encryption system that required KMS_KEK_B64
- [[concepts/lms-git-task-github-migration]] - The git-task migration that triggered the OAuth callback flow
- [[concepts/integrations-foundation]] - The 5-phase integrations system that introduced the oauth_accounts table and KMS infrastructure
- [[concepts/trajectory-security-audit]] - Fail-fast pattern on missing secrets (established for JWT_SECRET) not applied to KMS_KEK_B64
- [[concepts/trajectory-onboarding-flow]] - The onboarding debugging session that surfaced the pg_advisory_lock restart issue

## Sources

- [[daily/2026-04-24.md]] - Session (22:20): Three consecutive OAuth callback failures — missing migration, missing encryption key, env var not propagated to Docker container; each required separate debugging cycle
- [[daily/2026-04-25.md]] - Session (01:37): Same three-layer chain re-encountered after deploying GitHub OAuth — `oauth_accounts` migration not auto-applied, `KMS_KEK_B64` missing from `.env`, then missing from container env after being added to host; reinforced "each layer of infrastructure must be checked separately"
- [[daily/2026-05-01.md]] - Session (08:59): 502 errors after `docker compose build --no-cache` caused by dangling `pg_advisory_lock` from old container blocking new container's DB init; `docker compose restart backend` is safer
