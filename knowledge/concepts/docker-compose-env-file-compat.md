---
title: "Docker Compose env_file Compatibility Pitfall"
aliases: [env-file-required-false, compose-2-24, env-file-long-form, compose-version-pitfall, missing-env-file-fatal]
tags: [infrastructure, docker, deployment, compatibility, debugging]
sources:
  - "daily/2026-06-03.md"
created: 2026-06-03
updated: 2026-06-03
---

# Docker Compose env_file Compatibility Pitfall

The long-form `env_file:` syntax that lets you mark a file optional — `env_file: [{ path: ./svc/.env, required: false }]` — was added in Docker Compose 2.24. On older Compose binaries (still common on production hosts that haven't been upgraded recently) the parser rejects this syntax outright, which **aborts parsing of the entire `docker-compose.yml`** and so prevents *any* service from starting. The whole stack goes offline because of a single declaration on a single optional service. The safer pattern, when profile-gating an optional service, is to omit `env_file:` entirely and rely on the profile gate plus an application-level feature flag.

## Key Points

- Long-form `env_file:` with `required: false` needs Compose ≥2.24 — older parsers reject the schema and abort the entire `up` command, not just the affected service
- Missing `env_file:` referenced by short-form (`env_file: ./svc/.env`) is also fatal if the file is absent — Compose validates referenced paths at parse time before starting any container
- When the service is already gated by `profiles: [name]` and disabled by default, omitting `env_file:` altogether is the most portable fix — the optional service simply won't have those vars when it does run, which a real `.env.example` or explicit `docker compose --profile name up` can address
- An empty placeholder `.env` committed to git looks attractive but creates its own problems: it can still trigger a full build of the gated service if profiles aren't respected on a particular CLI invocation, and on Trajectory specifically would pull a ~2 GB torch image just to satisfy the parser
- General rule for compose YAML: features added in recent Compose releases (`required: false`, `develop:`, named volumes' `external: true` shorthand changes) are not portable to long-tail prod hosts — pin to the lowest-common-denominator syntax or check the Compose version on every target before using a newer feature

## Details

Docker Compose's parser is two-phase: it first reads and validates the YAML against the schema for its version, then starts services. Both phases run before *any* container starts. This is normally a virtue — it catches typos before they cause half-started stacks — but it means that a syntax error anywhere in the file is a global outage: no service starts, even ones that don't reference the broken declaration. The long-form `env_file` schema (`[{ path, required }]`) is one of those backward-incompatible additions; Compose 2.23 and earlier parse it as a list of strings and fail when they encounter a dict instead.

The Trajectory incident on 2026-06-03 is a clean illustration. The 2026-06-02 hotfix used the long-form syntax to mark `recsys/.env` optional, which worked on the dev host's recent Compose binary but failed on the prod Aeza VPS, taking the entire stack down. The diagnostic was non-obvious because the failure presents as "nothing starts" rather than "the recsys service has a problem" — every other service in the file is healthy in isolation but blocked at the parse step. The fix was to drop `env_file:` entirely from the recsys service definition. With `profiles: [recsys]` keeping the service from starting by default and the backend's `recsys_enabled=false` keeping the API from calling it, the absence of `env_file:` is irrelevant: the service that needed those vars isn't running.

The general principle: when authoring `docker-compose.yml` for a stack that runs on multiple hosts with potentially different Compose versions, treat the schema as if it were the oldest version you might encounter. Use only short-form syntax for `env_file`, `volumes`, `ports`, and `networks` unless you have positive confirmation that every target host runs a Compose new enough for the longer form. The corollary is that "marking a file optional" via schema is fragile — orchestration-level optionality (profiles) is more portable than schema-level optionality (`required: false`).

## Related Concepts

- [[concepts/recsys-optional-service-hotfix]] — The specific service where this compatibility pitfall surfaced; the 2026-06-03 follow-up dropped `env_file:` entirely after the long-form syntax broke prod
- [[concepts/deployment-env-propagation]] — Same family: deployment failures rooted in env var / config differences between dev and prod; this is the schema-level analog of the runtime-level env propagation problems documented there
- [[concepts/backend-worker-oom-diagnosis]] — The 502s during this incident had a separate root cause (worker OOM) — the compose parse failure was independent and resolving it didn't fix the OOM

## Sources

- [[daily/2026-06-03.md]] — Session (07:00): Long-form `env_file` with `required: false` discovered to need Compose ≥2.24; prod host on older Compose rejected the schema, taking the whole stack down; fix was to drop `env_file:` entirely on the recsys service since the profile gate already keeps it from starting by default
