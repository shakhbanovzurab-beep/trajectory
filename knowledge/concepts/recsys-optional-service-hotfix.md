---
title: "Recsys Optional Service Hotfix"
aliases: [recsys-compose-profile, recsys-env-optional, recsys-hotfix, docker-compose-profiles]
tags: [infrastructure, docker, deployment, recsys, hotfix]
sources:
  - "daily/2026-06-02.md"
  - "daily/2026-06-03.md"
created: 2026-06-03
updated: 2026-06-03
---

# Recsys Optional Service Hotfix

On 2026-06-02 the Trajectory stack became unstartable in environments missing `recsys/.env`, because the `recsys` service in `docker-compose.yml` hard-required the env file at compose-parse time. The hotfix moved `recsys` behind a Docker Compose `profiles: [recsys]` gate so it no longer starts by default, made its `env_file` reference tolerant of an absent file, and committed an empty `recsys/.env.example` so a fresh checkout can boot without the secret being scp'd first. This restores the property that the core stack (web, db, redis, scheduler, arq-worker) can come up independently of the recommender microservice. A follow-up on 2026-06-03 (merge commit `9562f04`) dropped the `env_file:` declaration entirely and set the backend default `recsys_enabled=false`, after the long-form `env_file` syntax was discovered to require Docker Compose ≥2.24.

## Key Points

- `recsys` service tagged with `profiles: [recsys]` — it is skipped by `docker compose up` unless `--profile recsys` is passed (or `COMPOSE_PROFILES=recsys` is set)
- `env_file:` on `recsys` made optional so a missing `recsys/.env` does not abort the entire compose parse — only the `recsys` service itself would fail to start, and it no longer starts by default
- `recsys/.env.example` committed (empty / placeholder) so a clean clone doesn't trip on the missing file, and developers have a known scaffold to fill in
- The hotfix is purely a deployment/composition change — no application code in `recsys/` was modified
- Net effect: production can recover from a missing `recsys/.env` without manual intervention; recsys becomes opt-in rather than opt-out

## Details

Docker Compose validates the entire `docker-compose.yml` (and referenced `env_file` paths) before starting any service. Before this hotfix, a missing `recsys/.env` failed the whole `docker compose up`, taking down the web app along with the recommender. The core product does not depend on recsys at runtime — the recommender is a separate microservice that the API gracefully falls back from when unavailable — so the all-or-nothing compose behavior was the wrong default. The two changes (profile gate + tolerant env_file) together flip the default: the stack comes up without recsys, and recsys only joins when explicitly requested.

The profile mechanism is the cleaner half of the fix. `profiles: [recsys]` is Docker Compose's native way of saying "this service is optional, skip it unless asked." It means production deploys that don't yet have `recsys/.env` scp'd don't even try to start the container, so there is no error to recover from. When recsys *is* wanted (dev, or prod after the secrets land), `docker compose --profile recsys up -d` brings it online. This pattern generalizes to any microservice that is not on the critical path — feature flags at the orchestration layer rather than at the application layer.

The `recsys/.env.example` is a documentation artifact more than a functional change. Empty or placeholder env-example files are standard practice for projects whose secrets are not in git: they signal to a new developer "yes, this file is expected here, fill in these keys." For Trajectory specifically, the existing CLAUDE.md note already documents that `.env` files are kept out of git and scp'd to servers manually, but the example file removes ambiguity about what keys recsys needs.

This hotfix invalidates the prior deployment assumption — captured in user memory — that `recsys/.env` must be scp'd before deploy or the stack fails. The new assumption: the stack boots without recsys, and recsys is brought up separately once its env is in place. Anything that relied on the old failure mode as a forcing function (e.g., "if I forget to copy the env, the deploy will yell at me") no longer holds; recsys can be silently absent.

## 2026-06-03 Follow-up — env_file Dropped Entirely

After the 2026-06-02 hotfix was deployed, prod still went down on the next `docker compose up -d`. Two causes compounded: (1) the long-form `env_file: [{ path: ..., required: false }]` syntax used to mark the file optional requires Docker Compose ≥2.24, and the prod host was on an older Compose that rejected it at parse time — taking the entire stack offline because no service can start when the file fails to parse; (2) a separate attempt to commit an empty `recsys/.env` placeholder via the GitLab web UI (commit `e2e11d8`) created divergence between GitHub and GitLab remotes. The follow-up fix dropped the `env_file:` declaration on `recsys` entirely (the profile gate alone keeps the service from starting by default) and set the backend default `recsys_enabled=false` so the API doesn't try to call the recommender when it isn't running. See [[concepts/docker-compose-env-file-compat]] for the version-compatibility pitfall and [[concepts/remote-divergence-merge-resolution]] for how the GitHub/GitLab divergence was resolved without force-push.

Enabling recsys now requires three explicit steps on the host: place a real `recsys/.env`, run `docker compose --profile recsys up -d --build`, and set `RECSYS_ENABLED=true` plus `RECSYS_ADMIN_TOKEN` in `backend/.env`. The two-layer disable (compose profile + backend feature flag) means even an accidental partial config can't bring the recommender into the request path.

## Related Concepts

- [[concepts/deployment-env-propagation]] — Same family of failure mode (env vars not reaching containers); this hotfix is the structural fix for one specific case where the symptom is total stack outage rather than a per-feature 500
- [[concepts/docker-compose-env-file-compat]] — Long-form `env_file` syntax requires Compose ≥2.24; dropping the declaration entirely is safer when profile-gating an optional service
- [[concepts/remote-divergence-merge-resolution]] — How the GitHub/GitLab divergence created during this incident was resolved via merge commit, not force-push
- [[concepts/backend-worker-oom-diagnosis]] — The 502 on `/recommendations` after the deploy failure pointed at a separate problem (worker OOM on heavy ML model load), not the compose config
- [[concepts/trajectory-construction-channels-migration]] — Other deployment-time changes shipped recently against the same compose stack; both touch how the stack initializes on a fresh server

## Sources

- [[daily/2026-06-02.md]] — Session (14:43): Recsys made non-required to restore prod — `docker-compose.yml` recsys service moved behind `profiles: [recsys]` so it doesn't start by default; `env_file` made tolerant of a missing `recsys/.env`; `recsys/.env.example` committed so clean checkouts don't fail
- [[daily/2026-06-03.md]] — Session (07:00): Long-form `env_file` syntax discovered to need Compose ≥2.24, breaking prod parse; follow-up dropped `env_file:` entirely and set backend default `recsys_enabled=false`; merge commit `9562f04` resolved GitHub/GitLab divergence from a web-UI commit (`e2e11d8`) that had pushed an empty `recsys/.env` placeholder
