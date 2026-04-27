"""Enqueue facade: API handlers call ``enqueue(...)`` without importing arq.

Reusing a single Redis connection pool avoids spinning up a new TCP conn for
every enqueue. The pool is lazy-initialized and is safe to call from the
FastAPI event loop (arq uses redis.asyncio under the hood).
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from arq import create_pool
from arq.connections import ArqRedis, RedisSettings

from app.config import settings

logger = logging.getLogger(__name__)

_pool: ArqRedis | None = None
_pool_lock = asyncio.Lock()


def _redis_settings() -> RedisSettings:
    return RedisSettings.from_dsn(settings.redis_url)


async def _get_pool() -> ArqRedis:
    global _pool
    if _pool is not None:
        return _pool
    async with _pool_lock:
        if _pool is None:
            _pool = await create_pool(_redis_settings())
            logger.info("ARQ enqueue pool ready: %s", settings.redis_url)
    return _pool


async def enqueue(task_name: str, *args: Any, **kwargs: Any) -> str | None:
    """Enqueue an ARQ job by function name. Returns the arq job id (or None).

    ``kwargs`` is forwarded directly to ``ArqRedis.enqueue_job`` — this covers
    ``_defer_by``, ``_defer_until``, ``_job_id`` (for idempotency), etc.
    """
    pool = await _get_pool()
    job = await pool.enqueue_job(task_name, *args, **kwargs)
    return job.job_id if job else None


async def close_pool() -> None:
    """Shut down the enqueue pool — call on app shutdown."""
    global _pool
    if _pool is not None:
        await _pool.aclose()
        _pool = None
        logger.info("ARQ enqueue pool closed")
