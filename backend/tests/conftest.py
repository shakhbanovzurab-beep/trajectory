"""Shared fixtures for the Trajectory backend test suite.

Unit tests run without external services. Integration tests need a real
PostgreSQL + Redis: set TRAJECTORY_TEST_DATABASE_URL and TRAJECTORY_TEST_REDIS_URL
before `pytest`. CI provides both via `services:` in ci.yml.
"""

from __future__ import annotations

import asyncio
import os
from collections.abc import AsyncIterator, Iterator

import pytest

# Inject env BEFORE any `app.*` import. `app.config.Settings` caches env at
# first import, so setting these late has no effect.
os.environ.setdefault(
    "DATABASE_URL", os.environ.get("TRAJECTORY_TEST_DATABASE_URL", ""),
)
os.environ.setdefault(
    "REDIS_URL",
    os.environ.get("TRAJECTORY_TEST_REDIS_URL", "redis://localhost:6379/0"),
)
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-do-not-use-in-prod")
os.environ.setdefault("ACCESS_TOKEN_EXPIRE_MINUTES", "60")
os.environ.setdefault("LOG_LEVEL", "WARNING")
os.environ.setdefault("ADMIN_PASSWORD", "admin-ci-test")
os.environ.setdefault("DATABASE_SSL", "off")


def _has_integration_env() -> bool:
    return bool(os.environ.get("TRAJECTORY_TEST_DATABASE_URL"))


@pytest.fixture(scope="session")
def event_loop() -> Iterator[asyncio.AbstractEventLoop]:
    """One event loop per session keeps async fixtures stable across tests."""
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest.fixture(autouse=True)
def _fast_bcrypt(monkeypatch: pytest.MonkeyPatch) -> None:
    """Drop bcrypt rounds 12 → 4 for the test run. A full 12-round hash is
    ~300ms; fixture-heavy tests would otherwise spend minutes in hashing.
    """
    import bcrypt

    orig = bcrypt.gensalt
    monkeypatch.setattr(bcrypt, "gensalt", lambda rounds=4, prefix=b"2b": orig(4, prefix))


@pytest.fixture(scope="session")
async def _integration_schema() -> AsyncIterator[None]:
    """Create the full schema once per session against the test database.

    Strategy: enable pgvector, create every table declared by the ORM
    (`Base.metadata.create_all` — covers users, refresh tokens, shop,
    channels, ...), then run `db_startup` to add the raw-SQL-only tables
    (chat messages, analytics, etc).
    """
    if not _has_integration_env():
        yield
        return

    from sqlalchemy import text

    # Import every module that registers a model, so metadata is complete.
    import importlib
    import pkgutil

    import app.models as _models_pkg
    for _info in pkgutil.iter_modules(_models_pkg.__path__):
        importlib.import_module(f"app.models.{_info.name}")

    from app.database import Base, engine
    from app.db_init import db_startup

    async with engine.begin() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.create_all)

    await db_startup()
    try:
        yield
    finally:
        await engine.dispose()


@pytest.fixture
async def db(_integration_schema) -> AsyncIterator[object]:
    """Per-test AsyncSession. Skips when integration env is absent."""
    if not _has_integration_env():
        pytest.skip("integration env (TRAJECTORY_TEST_DATABASE_URL) not set")

    from app.database import async_session

    async with async_session() as session:
        try:
            yield session
        finally:
            await session.rollback()


@pytest.fixture
async def client(_integration_schema) -> AsyncIterator[object]:
    """HTTP client wired to the FastAPI app via ASGI transport.

    slowapi rate limits share state across tests in the same process; we
    disable the limiter here so a chatty test file doesn't trip the /auth
    quota and start returning 429 to unrelated tests.
    """
    if not _has_integration_env():
        pytest.skip("integration env (TRAJECTORY_TEST_DATABASE_URL) not set")

    from httpx import ASGITransport, AsyncClient

    from app.main import app
    from app.services.cache_service import init_redis

    await init_redis()
    app.state.limiter.enabled = False

    transport = ASGITransport(app=app)
    async with AsyncClient(
        transport=transport, base_url="http://test",
    ) as http_client:
        yield http_client
