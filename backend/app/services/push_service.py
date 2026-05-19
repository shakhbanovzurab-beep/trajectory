import asyncio
import json
import logging

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)

_vapid = None  # cached py_vapid signing key


def _get_vapid():
    """Load the VAPID signing key once.

    ``webpush`` cannot parse a PEM passed as a plain string — it routes a
    string to ``Vapid.from_string``, which expects a raw base64 key and fails
    with an ASN.1 error. Building the ``Vapid`` object from the PEM ourselves
    and handing ``webpush`` that object is the supported path.
    """
    global _vapid
    if _vapid is None:
        from py_vapid import Vapid01  # noqa: PLC0415

        from app.config import settings  # noqa: PLC0415

        _vapid = Vapid01.from_pem(settings.vapid_private_key.encode())
    return _vapid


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
    """Deliver a push to one user using a fresh DB session.

    Safe for ``asyncio.create_task`` from a request handler: it does not
    borrow the request's session, which is closed once the response is sent.
    """
    await _notify([user_id], title, body, url)


async def notify_users_push(
    user_ids,
    title: str,
    body: str,
    url: str = "/",
) -> None:
    """Fan a push out to many users using a fresh DB session (background-safe)."""
    await _notify(list(user_ids), title, body, url)


async def _notify(user_ids: list[str], title: str, body: str, url: str) -> None:
    from app.database import async_session  # noqa: PLC0415

    try:
        async with async_session() as db:
            await send_push_to_users(db, user_ids, title, body, url)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Background push failed (%d users): %s", len(user_ids), exc)


async def send_push_to_user(
    db: AsyncSession,
    user_id: str,
    title: str,
    body: str,
    url: str = "/",
) -> None:
    await send_push_to_users(db, [user_id], title, body, url)


async def send_push_to_users(
    db: AsyncSession,
    user_ids,
    title: str,
    body: str,
    url: str = "/",
) -> None:
    uids = list({u for u in user_ids if u})
    if not uids:
        return
    result = await db.execute(
        text(
            "SELECT endpoint, p256dh, auth FROM push_subscriptions"
            " WHERE user_id = ANY(:uids)"
        ),
        {"uids": uids},
    )
    await _deliver(db, result.fetchall(), title, body, url)


async def notify_channel_push(
    channel_slug: str,
    sender_id: str,
    sender_name: str,
    body: str,
) -> None:
    """Background-safe: push a channel message to every subscriber who has
    not muted the channel (the sender is always excluded)."""
    from app.database import async_session  # noqa: PLC0415

    try:
        async with async_session() as db:
            ch = (await db.execute(
                text("SELECT id, name FROM channels WHERE slug = :slug"),
                {"slug": channel_slug},
            )).first()
            if not ch:
                return
            result = await db.execute(
                text(
                    "SELECT endpoint, p256dh, auth FROM push_subscriptions"
                    " WHERE user_id <> :sender AND user_id NOT IN ("
                    "   SELECT user_id FROM channel_mutes WHERE channel_id = :cid"
                    " )"
                ),
                {"sender": sender_id, "cid": ch.id},
            )
            await _deliver(
                db, result.fetchall(),
                ch.name, f"{sender_name}: {body}"[:200],
                f"/channels/{channel_slug}",
            )
    except Exception as exc:  # noqa: BLE001
        logger.warning("Channel push failed (channel=%s): %s", channel_slug, exc)


async def _deliver(db: AsyncSession, rows, title: str, body: str, url: str) -> None:
    if not rows:
        return
    payload = json.dumps({"title": title, "body": body, "url": url})
    results = await asyncio.gather(
        *(
            asyncio.to_thread(_send_one, r.endpoint, r.p256dh, r.auth, payload)
            for r in rows
        ),
        return_exceptions=True,
    )
    dead = [ep for ep in results if isinstance(ep, str)]
    if dead:
        await _purge_dead(db, dead)


async def _purge_dead(db: AsyncSession, endpoints: list[str]) -> None:
    """Drop subscriptions the push service reported as expired (404/410)."""
    await db.execute(
        text("DELETE FROM push_subscriptions WHERE endpoint = ANY(:eps)"),
        {"eps": endpoints},
    )
    await db.commit()


def _send_one(endpoint: str, p256dh: str, auth: str, payload: str) -> str | None:
    """Deliver one push. Returns the endpoint if it is gone, else None."""
    from pywebpush import WebPushException, webpush  # noqa: PLC0415

    from app.config import settings  # noqa: PLC0415

    try:
        webpush(
            subscription_info={
                "endpoint": endpoint,
                "keys": {"p256dh": p256dh, "auth": auth},
            },
            data=payload,
            vapid_private_key=_get_vapid(),
            vapid_claims={"sub": f"mailto:{settings.vapid_contact_email}"},
            timeout=10,
        )
        return None
    except WebPushException as exc:
        status = getattr(getattr(exc, "response", None), "status_code", None)
        if status in (404, 410):
            return endpoint  # subscription expired — caller purges it
        logger.warning("Push delivery failed %s: %s", endpoint[:50], exc)
        return None
    except Exception as exc:  # noqa: BLE001
        logger.warning("Push unexpected error %s: %s", endpoint[:50], exc)
        return None
