"""Liveness and readiness probes.

`/health/live` — process is alive (used by container orchestrator restarts).
`/health/ready` — dependencies (DB, Redis) are reachable, so the instance can
serve traffic. Use this for load-balancer health checks.
"""

from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import async_session

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/health", tags=["health"])

_PROBE_TIMEOUT = 2.0


async def _check_db() -> bool:
    try:
        session: AsyncSession
        async with async_session() as session:
            await asyncio.wait_for(
                session.execute(text("SELECT 1")), timeout=_PROBE_TIMEOUT,
            )
        return True
    except Exception as exc:
        logger.warning("Readiness probe: DB check failed: %s", exc)
        return False


async def _check_redis() -> bool:
    try:
        from app.services.cache_service import get_redis

        client = get_redis()
        if client is None:
            return False
        await asyncio.wait_for(client.ping(), timeout=_PROBE_TIMEOUT)
        return True
    except Exception as exc:
        logger.warning("Readiness probe: Redis check failed: %s", exc)
        return False


@router.get("/live")
async def live() -> dict:
    """Process is alive. Always 200 unless the event loop is dead."""
    return {"status": "ok"}


@router.get("/ready")
async def ready(response: Response) -> dict:
    """All required dependencies are reachable."""
    db_ok, redis_ok = await asyncio.gather(_check_db(), _check_redis())
    healthy = db_ok and redis_ok
    response.status_code = 200 if healthy else 503
    return {
        "status": "ok" if healthy else "degraded",
        "checks": {"db": db_ok, "redis": redis_ok},
    }
