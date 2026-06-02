"""Trigger a full recsys retrain (two-tower + GNN) in the recsys microservice.

Compute lives in the recsys container (torch/PyG); this task just pings its
guarded admin endpoint on a weekly cron. The recsys side runs the ETL export +
both trainers and self-activates the new version if it beats the current one.
"""

from __future__ import annotations

import logging

import httpx

from app.config import settings

logger = logging.getLogger(__name__)


async def recsys_weekly_retrain(ctx: dict) -> dict:
    """Kick off the recsys retrain pipeline (Sunday 04:00 UTC)."""
    if not settings.recsys_enabled:
        return {"status": "disabled"}
    url = f"{settings.recsys_url}/v1/admin/retrain"
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(url, headers={"x-recsys-token": settings.recsys_admin_token})
        resp.raise_for_status()
        logger.info("recsys retrain triggered: %s", resp.json())
        return {"status": "triggered"}
    except Exception as exc:  # noqa: BLE001 — log and let the next cron retry
        logger.warning("recsys retrain trigger failed: %s", exc)
        return {"status": "error", "detail": str(exc)}
