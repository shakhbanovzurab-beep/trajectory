"""Append-only audit trail for the integrations layer.

Rate-limited: callers can't flood the table to push older entries out of
the retention window. The limit is per-(user_id, action) bucket — coarser
than IP so automation doesn't starve on a shared NAT.
"""

from __future__ import annotations

import hashlib
import json
import logging

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.integration_audit_log import IntegrationAuditLog
from app.services.cache_service import cache_incr

logger = logging.getLogger(__name__)

_RATE_LIMIT_PER_SECOND = 1000
_RATE_LIMIT_TTL = 1


async def log(
    db: AsyncSession,
    *,
    action: str,
    user_id: str | None = None,
    company_id: int | None = None,
    provider: str | None = None,
    payload: dict | None = None,
    ip: str | None = None,
    user_agent: str | None = None,
    trace_id: str | None = None,
    error_text: str | None = None,
) -> None:
    """Record one audit event. Silently drops when the rate limit is hit."""
    if not await _within_rate_limit(user_id or "anon", action):
        return
    entry = IntegrationAuditLog(
        user_id=user_id,
        company_id=company_id,
        provider=provider,
        action=action,
        payload_hash=_hash_payload(payload),
        ip=ip,
        user_agent=(user_agent or "")[:500] or None,
        trace_id=(trace_id or "")[:32] or None,
        error_text=(error_text or "")[:500] or None,
    )
    db.add(entry)
    await db.commit()


async def _within_rate_limit(user_id: str, action: str) -> bool:
    key = f"audit:{action}:{user_id}"
    current = await cache_incr(key, ttl=_RATE_LIMIT_TTL)
    return current <= _RATE_LIMIT_PER_SECOND


def _hash_payload(payload: dict | None) -> str | None:
    if payload is None:
        return None
    body = json.dumps(payload, separators=(",", ":"), sort_keys=True, default=str)
    return hashlib.sha256(body.encode("utf-8")).hexdigest()
