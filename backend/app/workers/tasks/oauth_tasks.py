"""Proactive OAuth token refresh — avoid the 401 bounce on hot paths.

Cron every 60 seconds. Picks OAuth accounts whose access_token expires
within 5 minutes and triggers the lazy-refresh path, which is itself
race-safe (see ``oauth_service._acquire_refresh_lock``). We cap the
per-tick batch so a sudden backlog (e.g. after a provider outage) doesn't
swamp a single worker.
"""

from __future__ import annotations

import logging
from datetime import timedelta

from app.database import async_session
from app.services import oauth_service
from app.services.oauth.base import InvalidGrantError, TransientOAuthError

logger = logging.getLogger(__name__)

_BATCH_LIMIT = 50


async def refresh_oauth_tokens_cron(ctx: dict) -> dict:
    """Refresh soon-to-expire OAuth tokens. Returns a small summary for logs."""
    refreshed = 0
    failed = 0
    expired = 0
    async with async_session() as db:
        due = await oauth_service.due_for_refresh(
            db, within=timedelta(minutes=5), limit=_BATCH_LIMIT,
        )
    for account in due:
        outcome = await _refresh_one(account.id)
        if outcome == "ok":
            refreshed += 1
        elif outcome == "expired":
            expired += 1
        else:
            failed += 1
    if due:
        logger.info(
            "OAuth refresh tick: due=%d refreshed=%d expired=%d failed=%d",
            len(due), refreshed, expired, failed,
        )
    return {"due": len(due), "refreshed": refreshed, "expired": expired, "failed": failed}


async def _refresh_one(account_id: str) -> str:
    async with async_session() as db:
        try:
            await oauth_service.get_access_token(db=db, account_id=account_id)
        except InvalidGrantError:
            return "expired"
        except TransientOAuthError as exc:
            logger.info("Transient refresh failure for %s: %s", account_id, exc)
            return "transient"
        except Exception as exc:  # noqa: BLE001 — defensive boundary
            logger.warning("Refresh %s failed: %s", account_id, exc)
            return "failed"
    return "ok"
