"""Centralized pricing configuration — admin-editable, persisted in DB."""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)

# Default values used when DB has no overrides
_DEFAULTS: dict[str, Any] = {
    # B2C
    "b2c_pro_price": 990,
    "b2c_pro_days": 31,
    "b2c_annual_price": 7900,
    "b2c_annual_days": 366,
    # B2B
    "b2b_starter_price": 4990,
    "b2b_growth_price": 10990,
    "b2b_enterprise_price": 24990,
}

_FIELDS = tuple(_DEFAULTS.keys())


async def get_pricing(db: AsyncSession) -> dict[str, Any]:
    """Return full pricing config merged with defaults."""
    result: dict[str, Any] = {**_DEFAULTS}
    try:
        rows = await db.execute(text("SELECT key, value FROM pricing_config"))
        for row in rows.fetchall():
            if row.key in _DEFAULTS:
                result[row.key] = int(row.value)
    except Exception:
        logger.debug("pricing_config table not ready, using defaults")
    return result


async def update_pricing(db: AsyncSession, updates: dict[str, int]) -> dict[str, Any]:
    """Upsert pricing values. Only keys present in _DEFAULTS are accepted."""
    for key, value in updates.items():
        if key not in _DEFAULTS:
            continue
        await db.execute(
            text(
                "INSERT INTO pricing_config (key, value) VALUES (:key, :value)"
                " ON CONFLICT (key) DO UPDATE SET value = :value"
            ),
            {"key": key, "value": str(value)},
        )
    await db.commit()
    return await get_pricing(db)
