"""Async SQLAlchemy engine + session factory. Ported from backend pattern."""

from __future__ import annotations

import json
import ssl
from collections.abc import AsyncIterator
from pathlib import Path

from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from scraper.config import load_settings


class Base(DeclarativeBase):
    """Declarative base for every ORM table in the scraper."""


def _json_serializer(obj: object) -> str:
    """JSON columns store Cyrillic verbatim so substring search keeps working."""
    return json.dumps(obj, ensure_ascii=False)


def _connect_args() -> dict[str, object]:
    """Build ``connect_args`` honouring an optional CA bundle for managed TLS."""
    settings = load_settings()
    args: dict[str, object] = {"timeout": 10}
    ca_path = Path(settings.yc_ca_file) if settings.yc_ca_file else None
    if ca_path and ca_path.exists():
        args["ssl"] = ssl.create_default_context(cafile=str(ca_path))
    return args


def _make_engine() -> AsyncEngine:
    settings = load_settings()
    return create_async_engine(
        settings.database_url,
        echo=False,
        pool_size=10,
        max_overflow=20,
        pool_pre_ping=True,
        pool_recycle=300,
        pool_timeout=10,
        connect_args=_connect_args(),
        json_serializer=_json_serializer,
    )


_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def get_engine() -> AsyncEngine:
    """Return the process-wide async engine, building it lazily on first use."""
    global _engine
    if _engine is None:
        _engine = _make_engine()
    return _engine


def session_factory() -> async_sessionmaker[AsyncSession]:
    """Return the lazily-built async session factory bound to :func:`get_engine`."""
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(
            get_engine(), class_=AsyncSession, expire_on_commit=False
        )
    return _session_factory


async def get_session() -> AsyncIterator[AsyncSession]:
    """Yield one transactional async session — for use in scripts and tests."""
    async with session_factory()() as session:
        yield session
