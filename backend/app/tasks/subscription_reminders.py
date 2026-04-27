"""Daily cron task: send Pro subscription expiry reminders 3 days before end."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta

from sqlalchemy import text

from app.database import async_session
from app.services.email_service import send_subscription_expiry_reminder

logger = logging.getLogger(__name__)

_REMINDER_DAYS = 3


async def send_expiry_reminders() -> None:
    """Find Pro users whose subscription expires in exactly 3 days and email them."""
    target_date = (datetime.utcnow() + timedelta(days=_REMINDER_DAYS)).date()
    async with async_session() as db:
        rows = await db.execute(
            text(
                "SELECT email, name, pro_until FROM users"
                " WHERE subscription_plan = 'pro'"
                " AND pro_until::date = :target_date"
            ),
            {"target_date": target_date},
        )
        users = rows.fetchall()

    if not users:
        return

    logger.info("Sending expiry reminders to %d user(s)", len(users))
    tasks = [
        asyncio.to_thread(
            send_subscription_expiry_reminder,
            row.email,
            row.name,
            row.pro_until,
            _REMINDER_DAYS,
        )
        for row in users
    ]
    await asyncio.gather(*tasks, return_exceptions=True)
