"""Resilience under infrastructure failure.

Trajectory must degrade gracefully when Redis or PostgreSQL blink — those
outages are inevitable in production. These tests force each failure
mode and assert the observable contract: memory-fallback for cache, 503
from /health/ready, no uncaught 500s for the user.
"""

from __future__ import annotations

import asyncio
import contextlib

import pytest

from app.services import cache_service

pytestmark = pytest.mark.asyncio


@contextlib.asynccontextmanager
async def _redis_disabled(monkeypatch: pytest.MonkeyPatch):
    """Pretend Redis is unreachable. Cache_service keeps the public API
    and silently falls back to the in-process dict."""
    monkeypatch.setattr(cache_service, "_redis", None)
    yield


async def test_cache_set_and_get_roundtrip_without_redis(monkeypatch):
    async with _redis_disabled(monkeypatch):
        await cache_service.cache_set("chaos:key", {"n": 1}, ttl=60)
        result = await cache_service.cache_get("chaos:key")
    assert result == {"n": 1}


async def test_cache_incr_works_without_redis(monkeypatch):
    async with _redis_disabled(monkeypatch):
        first = await cache_service.cache_incr("chaos:counter", ttl=60)
        second = await cache_service.cache_incr("chaos:counter", ttl=60)
    assert (first, second) == (1, 2)


async def test_cache_ttl_expires_in_memory(monkeypatch):
    """Memory fallback must honour TTL or it leaks unboundedly."""
    async with _redis_disabled(monkeypatch):
        await cache_service.cache_set("chaos:short", "v", ttl=1)
        # Force TTL past without sleeping: monkey the time module in cache
        import time

        real = time.time
        monkeypatch.setattr(time, "time", lambda: real() + 2)
        assert await cache_service.cache_get("chaos:short") is None


async def test_health_ready_reports_redis_down(client, monkeypatch):
    """When Redis is gone, /health/ready must surface that to the LB so
    it stops routing traffic."""
    monkeypatch.setattr(cache_service, "_redis", None)
    resp = await client.get("/api/health/ready")
    assert resp.status_code == 503
    body = resp.json()
    assert body["status"] == "degraded"
    assert body["checks"]["redis"] is False
    assert body["checks"]["db"] is True  # DB still up


async def test_health_ready_reports_db_down(client, monkeypatch):
    """DB-side failure surfaces through the probe too."""
    from app.api import health as health_module

    async def _fail() -> bool:
        return False

    monkeypatch.setattr(health_module, "_check_db", _fail)
    resp = await client.get("/api/health/ready")
    assert resp.status_code == 503
    body = resp.json()
    assert body["checks"]["db"] is False


async def test_cache_get_survives_raising_redis(monkeypatch):
    """A hostile Redis that raises on every call must not blow up
    callers — they should see None, not a traceback."""

    class _AngryRedis:
        async def get(self, _key):
            raise ConnectionError("redis host unreachable")

        async def setex(self, *_args, **_kwargs):
            raise ConnectionError("redis host unreachable")

    monkeypatch.setattr(cache_service, "_redis", _AngryRedis())
    # get returns None, doesn't raise
    assert await cache_service.cache_get("whatever") is None
    # set swallows and falls back to memory
    await cache_service.cache_set("whatever", "v", ttl=60)


async def test_concurrent_cache_access_no_corruption(monkeypatch):
    """Under memory fallback, 20 concurrent incrs must still settle
    at exactly 20 — no lost increments from race."""
    async with _redis_disabled(monkeypatch):
        key = "chaos:concurrent"
        # Reset
        cache_service._memory_cache.pop(key, None)
        await asyncio.gather(*[
            cache_service.cache_incr(key, ttl=60) for _ in range(20)
        ])
        final = await cache_service.cache_get(key)
    # Memory fallback stores strings
    assert int(final) == 20
