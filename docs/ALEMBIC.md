# Alembic migration strategy

## Today's state (honest)

Trajectory has two schema authorities running side by side:

1. `backend/app/db_init.py` — 885 lines of `CREATE TABLE IF NOT EXISTS`
   statements, invoked at FastAPI startup. This is what actually
   populates production schema today.
2. `backend/alembic/versions/*.py` — ten incremental revisions. The
   chain used to have a duplicate revision ID (`a1b2c3d4e5f6`) that
   formed a cycle; that's fixed, but the chain still assumes tables
   like `meeting_rooms`, `shop_products`, `channel_messages` already
   exist (they're created by `db_init`, not by earlier migrations).

So `alembic upgrade head` on a pristine database **fails** today.
Don't use it as the bootstrap.

## How to run schema operations now

### Fresh install
1. Let FastAPI's lifespan call `db_startup()` to create everything.
2. `alembic stamp head` (once, manually) so Alembic knows it's
   up to date for future incremental changes.

### Add a new table / column (the right way going forward)
```bash
cd backend
alembic revision -m "add foo_table"
# edit alembic/versions/<new>_add_foo_table.py
alembic upgrade head    # apply locally
```
Do **not** add parallel `CREATE TABLE IF NOT EXISTS` in `db_init.py` —
migrations are the single source of truth for new work.

## The long-term plan

The goal is `db_init.py` → zero lines; `alembic upgrade head` →
complete schema. Three realistic milestones:

### Milestone 1 — stop making it worse (now, done this sprint)
- Cycle in revision graph is fixed (`c9e1f3a5d7b4_add_vacancy_interactions`
  renamed from the duplicate-ID file).
- `auth_refresh_tokens` added as an Alembic revision
  (`e4a7b9c2d8f3`), matching what `db_init` already creates.
- `db_init.py` header says "DEPRECATED", new tables go through
  Alembic only.

### Milestone 2 — baseline migration (next sprint)
- Generate one `alembic/versions/*_baseline.py` that reproduces the
  current production schema byte-for-byte (dump it with
  `pg_dump --schema-only`, translate the CREATE TABLEs).
- Point existing migrations at the baseline so fresh installs go
  `None → baseline → incremental…`.
- Stamp prod with `baseline` so `alembic upgrade head` becomes a
  no-op on already-migrated deployments.

### Milestone 3 — retire db_init.py
- Remove `db_startup()` call from `app/main.py` lifespan.
- Delete the file.
- Container entrypoint (see `scripts/entrypoint.sh`, pending) runs
  `alembic upgrade head` before starting uvicorn.

Until Milestone 2, `db_init.py` is load-bearing — do not delete.

## Useful commands

```bash
# See where you are.
alembic current

# See what the latest revision in the tree is.
alembic heads

# See the graph.
alembic history --verbose

# Create a new revision with empty upgrade/downgrade bodies.
alembic revision -m "describe the change"

# Preview the SQL without applying.
alembic upgrade head --sql

# Roll back exactly one step (safe on local DB; check downgrade() is
# sane before running on prod).
alembic downgrade -1
```

Set `DATABASE_SSL=off` when pointing Alembic at a local / test
PostgreSQL — `app/database.py` otherwise tries to negotiate TLS with
`ca.crt` and fails against a plain server.
