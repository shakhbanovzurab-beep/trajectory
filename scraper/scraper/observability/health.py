"""Health and readiness probes — used by ``/healthz`` and ``/readyz``."""

from __future__ import annotations

from dataclasses import dataclass

import redis.asyncio as redis
from sqlalchemy import text

from scraper.db.engine import session_factory
from scraper.storage import S3Storage


@dataclass(frozen=True)
class ProbeResult:
    """One subsystem's health: ``ok`` plus an optional reason string."""

    ok: bool
    detail: str | None = None


class HealthChecker:
    """Group probes for DB, Redis and S3 used by ``/readyz``."""

    def __init__(self, redis_client: redis.Redis, storage: S3Storage) -> None:
        self._redis = redis_client
        self._storage = storage

    async def ping_db(self) -> ProbeResult:
        try:
            async with session_factory()() as session:
                await session.execute(text("SELECT 1"))
        except Exception as exc:  # noqa: BLE001 — probe must never raise
            return ProbeResult(ok=False, detail=str(exc)[:200])
        return ProbeResult(ok=True)

    async def ping_redis(self) -> ProbeResult:
        try:
            await self._redis.ping()
        except Exception as exc:  # noqa: BLE001
            return ProbeResult(ok=False, detail=str(exc)[:200])
        return ProbeResult(ok=True)

    async def ping_s3(self) -> ProbeResult:
        try:
            await self._storage.head_bucket()
        except Exception as exc:  # noqa: BLE001
            return ProbeResult(ok=False, detail=str(exc)[:200])
        return ProbeResult(ok=True)

    async def ready(self) -> dict[str, ProbeResult]:
        """Run every probe; return a name→result mapping."""
        return {
            "db": await self.ping_db(),
            "redis": await self.ping_redis(),
            "s3": await self.ping_s3(),
        }
