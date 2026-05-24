# Project Guidelines

## Code Quality Requirements

This project enforces **100/100** scores on code health tools. All code changes must maintain these scores.

### Backend (Python) — `python-doctor`
- Run from `/root/trajectory/backend`: `python-doctor`
- Must score **100/100** across all categories: security, lint, complexity, structure, imports, exceptions, zen
- **Never cheat**: do not suppress rules for complexity or zen categories. Fix issues through real refactoring.
- Allowed suppressions are already configured in `pyproject.toml` (bandit/B404, B603, structure/no-tests, etc.)
- Key zen rules: functions max 75 lines, nesting max 5, params max 10, no dense-code
- Key complexity rule: cyclomatic complexity must stay under CC=15 per function
- When writing new functions, keep them small and focused. Extract helpers proactively.

### Frontend (React/TypeScript) — `react-doctor`
- Run from `/root/trajectory/frontend`: `npx react-doctor`
- Must score **100/100**
- Follow existing patterns in the codebase

## After Writing Code

After making code changes, always verify the relevant doctor score:
- Python changes: run `python-doctor` in `/root/trajectory/backend`
- React changes: run `npx react-doctor` in `/root/trajectory/frontend`

If the score drops below 100, fix the issues before considering the task complete.

After doctor checks pass, run `/security-review` to check for vulnerabilities. Fix any critical or high-severity findings before considering the task complete.

## Infrastructure

Two environments running the same `docker-compose.yml` (IP вынесен в `${SERVER_IP}` из `.env`):

### Dev — где идёт разработка
- Host: `root@intensesapphire` (Aeza VPS)
- Public IP: `193.233.232.246`
- Path: `/root/trajectory`
- Здесь пишем код и делаем коммиты

### Prod — Yandex Cloud, российский сервер
- Host: `trajectory@93.77.169.5` (`compute-vm-4-8-100-ssd-trajectory`)
- Public IP: `93.77.169.5`
- Path: `/home/trajectory/app`
- Domain: `https://x-trajectory.ru` (SSL от Let's Encrypt, auto-renew через сервис `certbot` в compose)
- Service user: `trajectory` (в группе `docker`)
- GitLab Runner: self-hosted, tag `trajectory-prod`, executor `shell`, работает от юзера `trajectory`

### CI/CD
- Файл: `.gitlab-ci.yml` в корне репо
- Триггер: push в `main` (любой remote — GitHub или GitLab триггерит pipeline в GitLab)
- Pipeline: `validate:compose` → `deploy:prod` → `verify:smoke`
- Деплой делает на проде в `/home/trajectory/app`: `git reset --hard $SHA` → `docker compose build --pull` → `alembic upgrade head` → `docker compose up -d --remove-orphans` → `nginx -s reload`
- Smoke-test: `curl https://x-trajectory.ru/api/health/live`

### Что НЕ в git и лежит только на серверах
- `.env` файлы (`/.env`, `backend/.env`, `frontend/.env`, `scraper/.env`) — секреты, переносим вручную через `scp`
- `backend/certs/yandex-ca.pem` — публичный CA Yandex Cloud для TLS-Postgres/Redis. На проде качаем командой: `curl -fsSL https://storage.yandexcloud.net/cloud-certs/CA.pem -o backend/certs/yandex-ca.pem`
- `backend/certs/yandex-master-sa-key.json` — приватный SA-ключ, переносим вручную
- `certbot/conf/` — Let's Encrypt сертификаты

## Git Workflow

Repositories (mirrored, both private):
- GitHub: `origin` → `shakhbanov/trajectory`
- GitLab: `gitlab` → `x-trajectory/trajectory` на `trajectory.gitlab.yandexcloud.net`

### When the user says "Принято"

This is a command to commit all current changes and push directly to `main` **в оба remote**. Follow these steps:

1. Stage all changed files
2. Commit with a clear message describing the changes
3. Push to `origin main` (GitHub)
4. Push to `gitlab main` (GitLab Yandex Cloud)

Если пуш в один из remote упал — сообщить пользователю и не пытаться форс-пушить.

### Commit messages
- Use clear, descriptive messages focused on "why" not "what"
- End with `Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>`

### Important
- Never force-push

## Behavioral Principles (Karpathy-Inspired)

Guidelines to reduce common LLM coding mistakes. Source: [forrestchang/andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills).

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

### 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them — don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

### 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

### 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it — don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

### 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.
