"""Feature-flag evaluator. In-memory 30 s cache to keep call sites cheap."""

from __future__ import annotations

import hashlib
import time
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.feature_flag import FeatureFlag

_CACHE_TTL = 30.0
_cache: dict[str, tuple[float, "_CachedFlag"]] = {}


@dataclass(frozen=True)
class _CachedFlag:
    enabled_percent: int
    user_allowlist: frozenset[str]
    company_override: dict[str, bool]


async def is_enabled(
    db: AsyncSession,
    *,
    key: str,
    user_id: str | None = None,
    company_id: int | None = None,
) -> bool:
    """Return True when the flag is active for this user/company combination."""
    flag = await _resolve(db, key)
    if flag is None:
        return False
    if company_id is not None:
        override = flag.company_override.get(str(company_id))
        if override is not None:
            return bool(override)
    if user_id and user_id in flag.user_allowlist:
        return True
    if flag.enabled_percent <= 0:
        return False
    if flag.enabled_percent >= 100:
        return True
    return _percent_bucket(key, user_id or "") < flag.enabled_percent


async def _resolve(db: AsyncSession, key: str) -> _CachedFlag | None:
    cached = _cache.get(key)
    if cached and cached[0] > time.time():
        return cached[1]
    result = await db.execute(select(FeatureFlag).where(FeatureFlag.key == key))
    row = result.scalar_one_or_none()
    if row is None:
        _cache.pop(key, None)
        return None
    flag = _CachedFlag(
        enabled_percent=row.enabled_percent or 0,
        user_allowlist=frozenset(row.enabled_for_users or ()),
        company_override={str(k): bool(v) for k, v in (row.company_override or {}).items()},
    )
    _cache[key] = (time.time() + _CACHE_TTL, flag)
    return flag


def _percent_bucket(key: str, user_id: str) -> int:
    digest = hashlib.sha256(f"{key}:{user_id}".encode()).digest()
    return digest[0] * 100 // 256  # 0..99


def is_flag_enabled_sync(key: str) -> bool:
    """Synchronous check from in-memory cache only. Returns False if not cached.

    Safe to call from non-async scoring hot-path. Relies on the async
    ``is_enabled`` having been called recently to populate the cache.
    """
    import time as _time
    cached = _cache.get(key)
    if cached and cached[0] > _time.time():
        return cached[1].enabled_percent >= 100
    return False


def invalidate_cache(key: str | None = None) -> None:
    """Drop the in-memory cache entry (or the whole cache when key is None)."""
    if key is None:
        _cache.clear()
    else:
        _cache.pop(key, None)
