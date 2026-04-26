"""ARQ задачи отправки email.

Endpoints не блокируются на SMTP/Mailgun: они кладут envelope в очередь
через `enqueue_email`, а воркер фактически отправляет.

Redis-пул — module-level singleton, чтобы не создавать TCP-соединение на
каждый enqueue (раньше пул создавался и закрывался на каждый вызов, что
добавляло сотни мс в latency регистрации).
"""

from __future__ import annotations

import logging

from arq import ArqRedis, create_pool
from arq.connections import RedisSettings

from app.config import get_settings
from app.services import email_service
from app.services.email.base import EmailEnvelope

logger = logging.getLogger(__name__)

_pool: ArqRedis | None = None


async def _get_pool() -> ArqRedis:
    global _pool
    if _pool is None:
        settings = get_settings()
        _pool = await create_pool(RedisSettings.from_dsn(settings.redis_url))
    return _pool


async def close_pool() -> None:
    global _pool
    if _pool is not None:
        await _pool.aclose()
        _pool = None


async def send_email(_ctx: dict, envelope_dict: dict) -> str | None:
    """ARQ-обёртка: восстанавливает envelope и зовёт фасад."""
    envelope = EmailEnvelope(
        to=tuple(envelope_dict["to"]),
        subject=envelope_dict["subject"],
        html=envelope_dict["html"],
        text=envelope_dict["text"],
        from_email=envelope_dict.get("from_email"),
        reply_to=envelope_dict.get("reply_to"),
        headers=dict(envelope_dict.get("headers", {})),
    )
    receipt = await email_service.deliver(envelope)
    return receipt.message_id if receipt else None


def _to_dict(envelope: EmailEnvelope) -> dict:
    return {
        "to": list(envelope.to),
        "subject": envelope.subject,
        "html": envelope.html,
        "text": envelope.text,
        "from_email": envelope.from_email,
        "reply_to": envelope.reply_to,
        "headers": dict(envelope.headers),
    }


async def enqueue_email(envelope: EmailEnvelope) -> None:
    """Положить письмо в ARQ-очередь. Если Redis недоступен — логируем."""
    try:
        redis = await _get_pool()
        await redis.enqueue_job("send_email", _to_dict(envelope))
    except Exception as exc:  # noqa: BLE001
        logger.error("Не удалось положить email в очередь: %s", exc)
