"""Unified cache: Redis when available, in-memory fallback."""

import asyncio
import json
import logging
import time
from typing import Any

from app.config import settings

logger = logging.getLogger(__name__)

_redis: Any = None
_memory_cache: dict[str, tuple[float, str]] = {}


def _resolve_redis_url() -> str:
    """Pick the active cache URL from cloud_config_service, falling back to env."""
    try:
        from app.services.cloud_config_service import get_cache_url

        return get_cache_url() or settings.redis_url
    except Exception:  # noqa: BLE001
        return settings.redis_url


def redis_connect_kwargs(url: str) -> dict:
    """Build redis.asyncio.from_url kwargs. Remote TLS (rediss://) needs a
    longer timeout, the Yandex managed-DB CA bundle and idle-connection
    health checks; local redis:// keeps tight timeouts. Shared with the WS
    pub/sub layer."""
    is_tls = url.startswith("rediss://")
    timeout = 10 if is_tls else 2
    kwargs: dict = {
        "decode_responses": True,
        "socket_connect_timeout": timeout,
        "socket_timeout": timeout,
    }
    if is_tls:
        # Managed Valkey drops idle connections — validate pooled connections
        # before use and keep them alive to avoid "Connection reset by peer".
        kwargs["health_check_interval"] = 30
        kwargs["socket_keepalive"] = True
        if settings.yc_ca_file:
            kwargs["ssl_ca_certs"] = settings.yc_ca_file
    return kwargs


async def init_redis() -> None:
    """Try to connect to Redis. Silently fall back to memory if unavailable."""
    global _redis
    url = _resolve_redis_url()
    try:
        import redis.asyncio as aioredis

        client = aioredis.from_url(url, **redis_connect_kwargs(url))
        await asyncio.wait_for(client.ping(), timeout=12)
        _redis = client
        logger.info("Redis connected: %s", url.split("@")[-1])
    except Exception as e:
        logger.warning("Redis unavailable (%s), using in-memory cache", e)
        _redis = None


async def close_redis() -> None:
    global _redis
    if _redis:
        await _redis.aclose()
        _redis = None


def get_redis() -> Any | None:
    """Return the active Redis client or None if running on memory fallback."""
    return _redis


async def cache_get(key: str) -> Any | None:
    """Get value from cache. Returns deserialized object or None."""
    if _redis:
        try:
            raw = await _redis.get(key)
            if raw is not None:
                return json.loads(raw)
        except Exception as exc:
            logger.debug("Redis cache_get failed for key=%s", key, exc_info=exc)
    else:
        if key in _memory_cache:
            ts, raw = _memory_cache[key]
            # TTL is handled by Redis; for memory we store expiry in set
            if ts > time.time():
                return json.loads(raw)
            else:
                del _memory_cache[key]
    return None


async def cache_set(key: str, value: Any, ttl: int = 300) -> None:
    """Store value in cache with TTL in seconds."""
    raw = json.dumps(value, ensure_ascii=False, default=str)
    if _redis:
        try:
            await _redis.setex(key, ttl, raw)
            return
        except Exception as exc:
            logger.debug("Redis cache_set failed for key=%s", key, exc_info=exc)
    _memory_cache[key] = (time.time() + ttl, raw)


async def cache_delete_pattern(pattern: str) -> None:
    """Delete keys matching pattern (e.g. 'stats:*')."""
    if _redis:
        try:
            cursor = 0
            while True:
                cursor, keys = await _redis.scan(cursor, match=pattern, count=100)
                if keys:
                    await _redis.delete(*keys)
                if cursor == 0:
                    break
            return
        except Exception as exc:
            logger.debug("Redis cache_delete_pattern failed for pattern=%s", pattern, exc_info=exc)
    # Memory fallback
    to_delete = [k for k in _memory_cache if _matches_pattern(k, pattern)]
    for k in to_delete:
        del _memory_cache[k]


async def cache_incr(key: str, ttl: int = 600) -> int:
    """Increment a counter in cache. Returns new value. Sets TTL on first call."""
    if _redis:
        try:
            val = await _redis.incr(key)
            if val == 1:
                await _redis.expire(key, ttl)
            return int(val)
        except Exception as exc:
            logger.debug("Redis cache_incr failed for key=%s", key, exc_info=exc)
    # Memory fallback
    if key in _memory_cache:
        ts, raw = _memory_cache[key]
        if ts > time.time():
            new_val = int(raw) + 1
            _memory_cache[key] = (ts, str(new_val))
            return new_val
        del _memory_cache[key]
    _memory_cache[key] = (time.time() + ttl, "1")
    return 1


async def cache_delete(key: str) -> None:
    """Delete a single cache entry by exact key."""
    if _redis:
        try:
            await _redis.delete(key)
            return
        except Exception as exc:
            logger.debug("Redis cache_delete failed for key=%s", key, exc_info=exc)
    _memory_cache.pop(key, None)


def _matches_pattern(key: str, pattern: str) -> bool:
    """Simple glob: only supports trailing '*'."""
    if pattern.endswith("*"):
        return key.startswith(pattern[:-1])
    return key == pattern
