"""Асинхронный движок БД и зависимость сессии для роутеров.

Pool настроен под удалённый Postgres (Timeweb): ~60ms RTT, ~800ms cold
connect — поэтому держим больше соединений горячими и регулярно пингуем,
чтобы не упасть на разорванном TCP.
"""

from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import get_settings

_settings = get_settings()
_connect_args: dict = {
    "server_settings": {"search_path": f"{_settings.db_schema},public"},
}
engine = create_async_engine(
    _settings.database_url,
    pool_pre_ping=True,
    pool_size=_settings.db_pool_size,
    max_overflow=_settings.db_max_overflow,
    pool_recycle=_settings.db_pool_recycle,
    pool_timeout=_settings.db_pool_timeout,
    echo=False,
    connect_args=_connect_args,
)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session
