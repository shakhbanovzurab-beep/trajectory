"""Fire-and-forget user event tracking for analytics.

Records discrete user actions (search, view, apply, etc.) into
user_event_log. Designed to be called via asyncio.create_task()
so it never blocks the main request path.
"""

from __future__ import annotations

import json
import logging

from sqlalchemy import text

from app.database import async_session

logger = logging.getLogger(__name__)

VALID_EVENTS = frozenset({
    "search",
    "view_vacancy",
    "favorite",
    "apply",
    "login",
    "profile_update",
    "resume_upload",
    "channel_message",
    "review_submit",
})

_INSERT_SQL = text("""
    INSERT INTO user_event_log (user_id, event_type, event_data, session_id)
    VALUES (:uid, :et, :ed, :sid)
""")


async def track(
    event_type: str,
    user_id: str | None = None,
    event_data: dict | None = None,
    session_id: str | None = None,
) -> None:
    """Persist one user event (swallows errors, never raises)."""
    if event_type not in VALID_EVENTS:
        return
    encoded = json.dumps(event_data, ensure_ascii=False) if event_data else None
    try:
        async with async_session() as db:
            await db.execute(
                _INSERT_SQL,
                {
                    "uid": user_id,
                    "et": event_type,
                    "ed": encoded,
                    "sid": session_id,
                },
            )
            await db.commit()
    except Exception:
        logger.exception("event_tracking: failed to record '%s'", event_type)
