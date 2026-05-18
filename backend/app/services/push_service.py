import asyncio
import json
import logging

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)


async def save_subscription(
    db: AsyncSession,
    user_id: str,
    endpoint: str,
    keys: dict,
) -> None:
    await db.execute(
        text("""
            INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
            VALUES (:user_id, :endpoint, :p256dh, :auth)
            ON CONFLICT (endpoint) DO UPDATE
              SET user_id = EXCLUDED.user_id
        """),
        {
            "user_id": user_id,
            "endpoint": endpoint,
            "p256dh": keys.get("p256dh", ""),
            "auth": keys.get("auth", ""),
        },
    )
    await db.commit()


async def remove_subscription(
    db: AsyncSession,
    user_id: str,
    endpoint: str,
) -> None:
    await db.execute(
        text("""
            DELETE FROM push_subscriptions
            WHERE user_id = :user_id AND endpoint = :endpoint
        """),
        {"user_id": user_id, "endpoint": endpoint},
    )
    await db.commit()


async def notify_user_push(
    user_id: str,
    title: str,
    body: str,
    url: str = "/",
) -> None:
    """Deliver a push using a fresh DB session.

    Safe for ``asyncio.create_task`` from a request handler: it does not
    borrow the request's session, which is closed once the response is sent.
    """
    from app.database import async_session  # noqa: PLC0415

    try:
        async with async_session() as db:
            await send_push_to_user(db, user_id, title, body, url)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Background push failed user=%s: %s", user_id, exc)


async def send_push_to_user(
    db: AsyncSession,
    user_id: str,
    title: str,
    body: str,
    url: str = "/",
) -> None:
    result = await db.execute(
        text(
            "SELECT endpoint, p256dh, auth FROM push_subscriptions"
            " WHERE user_id = :uid"
        ),
        {"uid": user_id},
    )
    rows = result.fetchall()
    if not rows:
        return

    payload = json.dumps({"title": title, "body": body, "url": url})
    tasks = [
        asyncio.to_thread(_send_one, r.endpoint, r.p256dh, r.auth, payload)
        for r in rows
    ]
    await asyncio.gather(*tasks, return_exceptions=True)


def _send_one(endpoint: str, p256dh: str, auth: str, payload: str) -> None:
    from pywebpush import WebPushException, webpush  # noqa: PLC0415

    from app.config import settings  # noqa: PLC0415

    try:
        webpush(
            subscription_info={
                "endpoint": endpoint,
                "keys": {"p256dh": p256dh, "auth": auth},
            },
            data=payload,
            vapid_private_key=settings.vapid_private_key,
            vapid_claims={"sub": f"mailto:{settings.vapid_contact_email}"},
        )
    except WebPushException as exc:
        logger.warning("Push delivery failed %s: %s", endpoint[:50], exc)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Push unexpected error %s: %s", endpoint[:50], exc)
