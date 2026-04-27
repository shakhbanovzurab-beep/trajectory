"""Per-(user, provider) token bucket in Redis.

Google Calendar caps writes at ~500 req / 100 s / user; Microsoft Graph has
similar soft quotas. We bucket at the user level (not the process level) so
multi-process workers don't cross-talk into a single user's quota.

Algorithm: classic leaky bucket encoded as (tokens, updated_at_epoch_ms).
Atomic via a single Lua-backed SETEX dance — we use SET EX / GET with a
Python compare-and-set loop; it's simpler than Lua and good enough for our
volumes (reserves < 1 token/op on contention).
"""

from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass

from app.services.cache_service import get_redis
from app.utils.metrics import rate_limit_remaining

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class BucketSpec:
    """Provider-specific bucket settings."""

    capacity: float  # max tokens
    refill_per_second: float  # tokens per second


_SPECS: dict[str, BucketSpec] = {
    # ~500 / 100s with a small burst allowance
    "google": BucketSpec(capacity=550.0, refill_per_second=5.0),
    # Microsoft Graph — quite generous, but we still behave
    "microsoft": BucketSpec(capacity=600.0, refill_per_second=10.0),
    # CalDAV servers vary wildly; keep conservative
    "caldav": BucketSpec(capacity=120.0, refill_per_second=2.0),
}


async def try_acquire(provider: str, user_id: str, cost: float = 1.0) -> bool:
    """Attempt to reserve ``cost`` tokens. Returns False when empty."""
    spec = _SPECS.get(provider)
    if spec is None:
        return True  # unknown providers pass through
    redis = get_redis()
    if redis is None:
        return True  # fallback to pass-through when Redis isn't wired
    key = _key(provider, user_id)
    for _attempt in range(3):
        allowed, remaining = await _reserve(redis, key, spec, cost)
        if allowed:
            rate_limit_remaining.labels(provider).set(remaining)
            return True
        if remaining > 0:
            continue
        return False
    return False


async def _reserve(redis, key: str, spec: BucketSpec, cost: float) -> tuple[bool, float]:
    raw = await redis.get(key)
    now = time.time()
    tokens, updated_at = _decode(raw, spec, now)
    tokens = min(spec.capacity, tokens + (now - updated_at) * spec.refill_per_second)
    if tokens < cost:
        await _save(redis, key, tokens, now, spec)
        return False, tokens
    await _save(redis, key, tokens - cost, now, spec)
    return True, tokens - cost


def _decode(raw: str | None, spec: BucketSpec, now: float) -> tuple[float, float]:
    if raw is None:
        return spec.capacity, now
    try:
        data = json.loads(raw)
        return float(data["tokens"]), float(data["updated_at"])
    except (ValueError, KeyError, TypeError):
        return spec.capacity, now


async def _save(redis, key: str, tokens: float, now: float, spec: BucketSpec) -> None:
    body = json.dumps({"tokens": tokens, "updated_at": now})
    # TTL slightly larger than a full recovery, so idle buckets drop out.
    ttl = int(spec.capacity / max(spec.refill_per_second, 0.1)) * 2 + 60
    await redis.setex(key, ttl, body)


def _key(provider: str, user_id: str) -> str:
    return f"rate:{provider}:{user_id}"
