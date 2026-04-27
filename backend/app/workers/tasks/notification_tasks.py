"""ARQ worker — single-channel notification delivery.

Executes what :mod:`notifications.dispatcher` fanned out. Retry is owned by
ARQ's built-in ``tries`` (3 by default); permanent errors are dropped after
logging.
"""

from __future__ import annotations

import logging

from app.services.notifications.base import (
    Notifier,
    NotifierError,
    NotifierPermanentError,
)
from app.services.notifications.dispatcher import render_for
from app.services.notifications.email_notifier import EmailNotifier
from app.services.notifications.mattermost_notifier import MattermostNotifier
from app.services.notifications.slack_notifier import SlackNotifier
from app.services.notifications.telegram_notifier import TelegramNotifier

logger = logging.getLogger(__name__)

_NOTIFIERS: dict[str, Notifier] = {
    "slack": SlackNotifier(),
    "mattermost": MattermostNotifier(),
    "telegram": TelegramNotifier(),
    "email": EmailNotifier(),
}


async def deliver_notification_job(
    ctx: dict,
    channel_id: str,
    channel_type: str,
    template: str,
    context: dict,
    config: dict,
    attachments_b64: list[tuple[str, str, str]],
) -> dict:
    notifier = _NOTIFIERS.get(channel_type)
    if notifier is None:
        logger.warning("No notifier registered for channel_type=%s", channel_type)
        return {"delivered": False, "reason": "unknown channel"}
    message = await render_for(
        channel_type=channel_type,
        template=template,
        context=context,
        attachments_b64=tuple(tuple(t) for t in attachments_b64),
    )
    try:
        receipt = await notifier.send(config=config, message=message)
    except NotifierPermanentError as exc:
        logger.info("Notification %s (%s) dropped: %s", channel_id, channel_type, exc)
        return {"delivered": False, "permanent": True, "reason": str(exc)}
    except NotifierError as exc:
        logger.info("Notification %s (%s) retryable: %s", channel_id, channel_type, exc)
        raise
    return {
        "delivered": True,
        "channel_id": channel_id,
        "external_id": receipt.external_id,
    }
