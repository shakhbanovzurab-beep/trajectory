---
title: "LMS Git-Task GitHub Migration"
aliases: [git-task-github, github-repos-lms, student-github-repos, self-hosted-to-github]
tags: [lms, backend, frontend, github, oauth, architecture, migration]
sources:
  - "daily/2026-04-24.md"
  - "daily/2026-04-25.md"
created: 2026-04-24
updated: 2026-04-25
---

# LMS Git-Task GitHub Migration

On 2026-04-24, the Trajectory LMS git-task step was migrated from self-hosted bare repositories (created via `git init --bare` on the server, exposed through nginx's `git-http-backend`) to student-owned GitHub repositories created via the GitHub REST API. The migration rewrote `lms_git_service.py` entirely (332 lines changed) and added a new `GitHubOAuthProvider` to the integrations framework.

## Key Points

- Self-hosted bare repos under `/var/lms-git/` replaced with repos in students' own GitHub accounts — repos survive after course completion as portfolio items
- All server-side git dependencies eliminated: no more `subprocess`, `shutil`, `tempfile`, or git binary requirement
- GitHub OAuth added as a new provider (`GitHubOAuthProvider`) following the existing Google/Microsoft/Yandex pattern
- Repos created via `POST /user/repos` with naming convention `trajectory-{course_slug}-{step_slug}`, max 90 chars
- Verification checks (file_exists, file_contains, branch_exists, commit_count_min) now use GitHub REST API instead of cloning to a temp dir

## Details

The original git-task architecture required the server to manage bare git repositories: creating them via `git init --bare`, seeding starter files via a clone-commit-push cycle in a temp directory, exposing them through nginx `git-http-backend`, and verifying solutions by cloning to another temp dir and running checks. This approach had several drawbacks: it required the `git` binary on the server, needed dedicated storage (`/var/lms-git/`), required nginx configuration for `git-http-backend`, and produced repositories that disappeared when the server was decommissioned — students had no lasting artifact from their coursework.

The new architecture delegates repository hosting to GitHub. When a student encounters a git-task step, the frontend (`GitTaskStep.tsx`) first checks GitHub connection status via `GET /api/learn/github/status`. If unconnected, the student clicks "Подключить GitHub" which initiates the standard OAuth flow through `integrations_oauth.py`. Once connected, "Создать репозиторий на моём GitHub" calls `POST /api/learn/steps/{id}/git/init`, which creates a public repo in the student's GitHub account via the GitHub REST API, seeds starter files via the Contents API (`PUT /repos/{owner}/{repo}/contents/{path}`), and stores the metadata (clone_url, html_url) in `lms_git_repos`. The student then clones locally, works, pushes to their own GitHub, and clicks "Проверить" — which triggers verification via GitHub API calls (fetching file contents, checking branches, counting commits).

A key design decision was to make repos public (`"private": false`) so they serve as portfolio items. The naming convention `trajectory-{course_slug}-{step_slug}` provides clear provenance. If a repo with the same name already exists (GitHub returns 422), the system fetches and reuses it rather than erroring — handling the case where a student retries repo creation.

The migration also simplified deployment: the Dockerfile no longer needs the `git` package, nginx no longer needs `git-http-backend` configuration, and no persistent storage volume is needed for `/var/lms-git/`. All state lives in GitHub and the `lms_git_repos` database table.

## GitHub REST API Usage

The service uses several GitHub API endpoints:

- `POST /user/repos` — create repo in authenticated user's account
- `PUT /repos/{owner}/{repo}/contents/{path}` — seed starter files (requires `sha` of existing file for updates)
- `GET /repos/{owner}/{repo}/contents/{path}` — verify file existence and contents (base64-encoded)
- `GET /repos/{owner}/{repo}/branches/{branch}` — verify branch existence
- `GET /repos/{owner}/{repo}/commits` — count commits for `commit_count_min` check
- `DELETE /repos/{owner}/{repo}` — repo reset (destroys and allows recreation)

## Frontend Flow

The `GitTaskStep.tsx` component now has a 3-state flow:

1. **Connection check** — `useEffect` on mount calls `/api/learn/github/status`; shows loading state
2. **Not connected** — shows instructions + amber warning + "Подключить GitHub" button that initiates OAuth redirect
3. **Connected** — shows `@login`, "Создать репозиторий на моём GitHub" button, then clone URL + verify/reset once repo exists

## Deployment Issues (2026-04-24 Evening)

The deployment session revealed three consecutive OAuth callback failures, each exposing a missing dependency:

1. **Migration not applied:** The `oauth_accounts` table did not exist in production — `alembic upgrade head` had not been run after deploying the new code.
2. **Encryption key missing:** `KMS_KEK_B64` (Fernet key for encrypting OAuth tokens at rest) was not in the production `.env` file.
3. **Env var not propagated:** `KMS_KEK_B64` was added to `.env` on the host but docker-compose was not configured to pass it into the container.

Additionally, `lms_ext.py` was updated with a new function signature (adding `user_id`) and a new endpoint for checking GitHub connection status. Both python-doctor and react-doctor maintained 100/100 scores after all changes.

See [[concepts/deployment-env-propagation]] for the general pattern and [[concepts/oauth-token-encryption]] for the Fernet/KMS encryption design.

## Related Concepts

- [[concepts/lms-step-component-architecture]] - The step type system that git_task is part of (7th step type alongside block/table/quiz/python/sql/notebook)
- [[concepts/github-oauth-provider]] - The OAuth provider implementation enabling GitHub account linking
- [[concepts/oauth-token-encryption]] - Fernet encryption of OAuth tokens at rest with KMS_KEK_B64
- [[concepts/deployment-env-propagation]] - The three-failure deployment debugging chain
- [[concepts/trajectory-security-audit]] - OAuth token handling follows security patterns established in the audit
- [[concepts/browser-python-runner]] - Another step type with external execution infrastructure (Pyodide for Python, GitHub for git)
- [[concepts/sandbox-hardening]] - The self-hosted approach required sandboxing git operations; GitHub migration eliminates this concern entirely

## Sources

- [[daily/2026-04-24.md]] - Session (~15:00): Complete rewrite of lms_git_service.py from self-hosted bare repos to GitHub REST API; GitHubOAuthProvider added; GitTaskStep.tsx expanded with connection flow
- [[daily/2026-04-24.md]] - Session (22:20): Deployment verification — Alembic migration manual apply, Fernet token encryption with KMS_KEK_B64, three sequential OAuth callback failures debugged
- [[daily/2026-04-25.md]] - Session (01:37): Continuation of the migration — same three-layer infrastructure debugging chain (missing migration → missing KMS_KEK_B64 → key not in container) re-encountered after deploy, reinforcing the pattern
