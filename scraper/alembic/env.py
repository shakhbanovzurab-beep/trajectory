"""Alembic async env. Mirrors the backend pattern but targets scraper.db.orm.Base."""

import asyncio
from logging.config import fileConfig

from sqlalchemy import pool
from sqlalchemy.ext.asyncio import create_async_engine

from alembic import context

from scraper.config import load_settings
from scraper.db.engine import Base
from scraper.db import orm  # noqa: F401  # registers ORM tables with Base.metadata

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata
_settings = load_settings()


def run_migrations_offline() -> None:
    context.configure(
        url=_settings.database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        version_table="alembic_version",
        version_table_schema="scraper",
        include_schemas=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def _do_run(connection) -> None:
    # Ensure the version-table schema exists before alembic tries to write to it.
    connection.exec_driver_sql('CREATE SCHEMA IF NOT EXISTS "scraper"')
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        version_table="alembic_version",
        version_table_schema="scraper",
        include_schemas=True,
    )
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online_async() -> None:
    engine = create_async_engine(_settings.database_url, poolclass=pool.NullPool)
    async with engine.connect() as connection:
        await connection.run_sync(_do_run)
    await engine.dispose()


def run_migrations_online() -> None:
    asyncio.run(run_migrations_online_async())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
