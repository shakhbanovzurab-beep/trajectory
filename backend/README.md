# Backend Траектория

FastAPI + SQLAlchemy 2 (async) + Alembic + ARQ + PostgreSQL 16 (pgvector) + Redis.

## Локальный запуск

Из корня репо: `docker compose up backend`. Локально без Docker:

```bash
cd backend
pip install -e ".[dev]"
alembic upgrade head
python -m scripts.seed_dstu
uvicorn app.main:app --reload
```

## Качество

Перед коммитом:

```bash
python-doctor
pytest
```

`python-doctor` должен выдавать **100/100**. Suppression-ы настраиваются в `pyproject.toml`.

## Структура

- `app/api/` — HTTP роутеры (auth, oauth, profiles, …)
- `app/models/` — ORM-модели (по файлу на сущность)
- `app/services/` — бизнес-логика
- `app/workers/` — ARQ background tasks
- `app/schemas/` — Pydantic DTO
- `alembic/` — миграции
- `tests/` — pytest (unit, integration, contract)
- `scripts/` — служебные скрипты (seed, импорт)
