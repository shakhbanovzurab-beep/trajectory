"""Token-bucket rate limiter backed by Redis (fakeredis in tests)."""

from __future__ import annotations

import fakeredis.aioredis
import pytest

from app.services import cache_service
from app.services.calendar import rate_limiter
from app.services.calendar.rate_limiter import _SPECS, BucketSpec


@pytest.fixture(autouse=True)
def _stub_redis(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = fakeredis.aioredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(cache_service, "_redis", fake)
    yield
    monkeypatch.setattr(cache_service, "_redis", None)


async def test_fresh_bucket_allows_burst():
    assert await rate_limiter.try_acquire("google", "user-1", cost=10) is True


async def test_bucket_empties_then_refuses(monkeypatch: pytest.MonkeyPatch):
    # Shrink capacity so we can exhaust it in a few calls.
    monkeypatch.setitem(
        _SPECS, "google", BucketSpec(capacity=3.0, refill_per_second=0.0),
    )
    for _ in range(3):
        assert await rate_limiter.try_acquire("google", "u")
    assert await rate_limiter.try_acquire("google", "u") is False


async def test_unknown_provider_passes_through():
    assert await rate_limiter.try_acquire("no-such-provider", "u")


async def test_redis_unavailable_passes_through(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(cache_service, "_redis", None)
    assert await rate_limiter.try_acquire("google", "u")


async def test_per_user_buckets_are_isolated(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setitem(
        _SPECS, "google", BucketSpec(capacity=1.0, refill_per_second=0.0),
    )
    assert await rate_limiter.try_acquire("google", "user-a") is True
    assert await rate_limiter.try_acquire("google", "user-b") is True
    assert await rate_limiter.try_acquire("google", "user-a") is False
