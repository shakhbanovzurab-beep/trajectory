"""Webhook delivery worker with tenacity retries and DLQ parking.

One ARQ job per delivery. On a retryable failure we reschedule ourselves
with exponential backoff up to :data:`_MAX_ATTEMPTS`; 4xx (except 408/429)
short-circuits straight to DLQ. The ``webhook_deliveries`` row is the
source of truth — ARQ's own retry is intentionally unused so DB state
always reflects what was tried.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import time
import traceback
from datetime import datetime, timezone

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import async_session
from app.models.webhook import DeadLetter, OutboundWebhook, WebhookDelivery
from app.services import crypto_service
from app.services.webhook_dispatcher import serialize_payload
from app.utils.metrics import dlq_size, webhook_delivery_latency_seconds
from app.workers.queue import enqueue

logger = logging.getLogger(__name__)

_MAX_ATTEMPTS = 8
_INITIAL_BACKOFF = 2.0
_BACKOFF_FACTOR = 2.5
_BACKOFF_CEILING = 3600.0  # 1 hour
_HARD_4XX: frozenset[int] = frozenset({400, 401, 403, 404, 410, 422})


async def deliver_webhook_job(ctx: dict, delivery_id: str) -> dict:
    """Attempt one delivery. Reschedules itself on retryable outcomes."""
    started = time.monotonic()
    async with async_session() as db:
        delivery = await _load_delivery(db, delivery_id)
        if delivery is None or delivery.status in ("delivered", "dlq"):
            return {"skipped": True}
        hook = await _load_hook(db, delivery.webhook_id)
        if hook is None:
            return {"skipped": True, "reason": "hook missing"}
        outcome = await _attempt_delivery(db, delivery, hook)
    _observe_latency(started, outcome)
    return {"outcome": outcome, "delivery_id": delivery_id}


async def _attempt_delivery(
    db: AsyncSession, delivery: WebhookDelivery, hook: OutboundWebhook,
) -> str:
    body = serialize_payload(delivery.payload or {})
    delivery.attempts = (delivery.attempts or 0) + 1
    delivery.status = "in_flight"
    await db.commit()
    try:
        resp = await _post_webhook(hook, body)
    except httpx.HTTPError as exc:
        return await _handle_transient(db, delivery, f"network: {exc}")
    if 200 <= resp.status_code < 300:
        return await _mark_delivered(db, delivery, resp)
    if resp.status_code in _HARD_4XX:
        return await _mark_dlq(db, delivery, hook, f"hard {resp.status_code}")
    return await _handle_transient(db, delivery, f"status {resp.status_code}")


async def _post_webhook(hook: OutboundWebhook, body: bytes) -> httpx.Response:
    secret = _decrypt_secret(hook)
    timestamp = datetime.now(timezone.utc).isoformat()
    signature = _sign(secret, timestamp, body)
    headers = {
        "Content-Type": "application/json",
        "X-Trajectory-Timestamp": timestamp,
        "X-Trajectory-Signature": signature,
    }
    if hook.headers:
        headers.update(hook.headers)
    async with httpx.AsyncClient(timeout=10) as client:
        return await client.post(hook.url, content=body, headers=headers)


def _decrypt_secret(hook: OutboundWebhook) -> str:
    if not hook.secret_enc:
        return ""
    return crypto_service.decrypt_str(bytes(hook.secret_enc))


def _sign(secret: str, timestamp: str, body: bytes) -> str:
    message = timestamp.encode("utf-8") + b"." + body
    return hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()


async def _mark_delivered(
    db: AsyncSession, delivery: WebhookDelivery, resp: httpx.Response,
) -> str:
    delivery.status = "delivered"
    delivery.response_status = resp.status_code
    delivery.response_body_hash = hashlib.sha256(resp.content or b"").hexdigest()
    delivery.delivered_at = datetime.now(timezone.utc)
    delivery.last_error = None
    await db.commit()
    return "delivered"


async def _handle_transient(
    db: AsyncSession, delivery: WebhookDelivery, reason: str,
) -> str:
    if delivery.attempts >= _MAX_ATTEMPTS:
        hook_id = delivery.webhook_id
        hook = await _load_hook(db, hook_id)
        if hook is None:
            delivery.status = "failed"
            delivery.last_error = reason[:500]
            await db.commit()
            return "failed"
        return await _mark_dlq(db, delivery, hook, reason)
    delivery.status = "pending"
    delivery.last_error = reason[:500]
    delay = _backoff(delivery.attempts)
    await db.commit()
    await enqueue("deliver_webhook_job", str(delivery.id), _defer_by=delay)
    return "retry"


async def _mark_dlq(
    db: AsyncSession,
    delivery: WebhookDelivery,
    hook: OutboundWebhook,
    reason: str,
) -> str:
    delivery.status = "dlq"
    delivery.last_error = reason[:500]
    db.add(
        DeadLetter(
            source="webhook",
            job_name="deliver_webhook_job",
            job_args={
                "delivery_id": str(delivery.id),
                "webhook_id": str(hook.id),
                "url": hook.url,
                "event_type": delivery.event_type,
            },
            error_class="WebhookDeliveryError",
            error_text=reason[:1000],
            stack_hash=hashlib.sha256(traceback.format_exc().encode()).hexdigest()[:64],
        ),
    )
    await db.commit()
    dlq_size.labels("webhook").inc()
    return "dlq"


def _backoff(attempt: int) -> float:
    delay = _INITIAL_BACKOFF * (_BACKOFF_FACTOR ** max(0, attempt - 1))
    return min(delay, _BACKOFF_CEILING)


def _observe_latency(started: float, outcome: str) -> None:
    bucket = {
        "delivered": "success",
        "retry": "retry",
        "dlq": "dlq",
        "failed": "dlq",
    }.get(outcome, "retry")
    webhook_delivery_latency_seconds.labels(bucket).observe(time.monotonic() - started)


async def _load_delivery(
    db: AsyncSession, delivery_id: str,
) -> WebhookDelivery | None:
    result = await db.execute(
        select(WebhookDelivery).where(WebhookDelivery.id == delivery_id),
    )
    return result.scalar_one_or_none()


async def _load_hook(db: AsyncSession, hook_id) -> OutboundWebhook | None:  # noqa: ANN001
    result = await db.execute(
        select(OutboundWebhook).where(OutboundWebhook.id == hook_id),
    )
    return result.scalar_one_or_none()
