"""Shop background tasks for APScheduler."""

from __future__ import annotations

import logging

from sqlalchemy import text

from app.database import async_session

logger = logging.getLogger(__name__)


async def check_price_drop_notifications() -> None:
    """Notify wishlist users about price drops (runs daily)."""
    async with async_session() as db:
        rows = await db.execute(text("""
            SELECT DISTINCT w.user_id, w.product_id, p.title, p.price,
                   ph.old_price
            FROM shop_wishlist_items w
            JOIN shop_products p ON p.id = w.product_id
            JOIN shop_price_history ph ON ph.product_id = p.id
            WHERE w.notify_price_drop = true
              AND ph.new_price < ph.old_price
              AND ph.changed_at > NOW() - INTERVAL '24 hours'
        """))
        notifications = rows.fetchall()
        if not notifications:
            return
        for row in notifications:
            try:
                from app.services.push_service import send_push_to_user
                await send_push_to_user(
                    db, row.user_id,
                    title="Снижение цены",
                    body=f"{row.title}: {row.old_price // 100} → {row.price // 100} ₽",
                    url=f"/shop/product/{row.product_id}",
                )
            except Exception as exc:
                logger.debug("Push failed for user %s: %s", row.user_id, exc)
        logger.info("Sent %d price-drop notifications", len(notifications))
