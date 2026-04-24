# Траектория (Traektoria)

SaaS-платформа для связки **студент ↔ вуз ↔ работодатель**. Multi-tenant университетская экосистема с рекомендательным движком матчинга, видео-интервью, коммьюнити и отзывами.

## Стек

- **Backend**: FastAPI, SQLAlchemy 2 async, Alembic, ARQ, PostgreSQL 16 + pgvector, Redis 7
- **Frontend**: единый Vite SPA, React 19, TypeScript 5 strict, Tailwind 4, Radix UI, Zustand, TanStack Query, React Router 7
- **Файлы**: S3-совместимое хранилище (MinIO локально / Timeweb/Yandex в проде)
- **Видео**: LiveKit self-host
- **Email**: Mailgun
- **OAuth**: Yandex, VK ID, Mail.ru, GitHub

## Быстрый старт (dev)

```bash
cp .env.example .env
# заполнить секреты в .env
docker compose up --build
```

После запуска:
- Frontend: http://localhost:5173
- API: http://localhost:8000 (OpenAPI: http://localhost:8000/docs)
- MinIO console: http://localhost:9001 (admin/minioadmin)

## Качество кода

- Backend: из `/root/traektoria/backend` запускать `python-doctor` — должен быть 100/100
- Frontend: из `/root/traektoria/frontend` запускать `npx react-doctor` — должен быть 100/100
- После изменений — `/security-review`

## Дорожная карта

Фазовый план до MVP — см. `/root/.claude/plans/https-docs-google-com-spreadsheets-d-1oi-refactored-waterfall.md`.

## Память проекта

Знания компилируются в `knowledge/` через `/compile-memory`. Подробнее — см. `CLAUDE.md`.

## Репозиторий

`github.com/shakhbanov/trajectory` (приватный).
