"""ARQ worker entry point.

Launch with:
    arq app.workers.arq_worker.WorkerSettings

This worker is intentionally empty on startup — Phase 1 registers only the
scaffolding. Subsequent phases append to ``WorkerSettings.functions`` and
``WorkerSettings.cron_jobs`` (OAuth refresh cron in Phase 2, calendar sync
jobs in Phase 3, interview workflow / webhook delivery in Phase 4).
"""

from __future__ import annotations

import logging

from arq.connections import RedisSettings
from arq.cron import cron

from app.config import settings
from app.utils.logging_config import configure_logging
from app.utils.observability import init_sentry
from app.workers.tasks.calendar_tasks import (
    handle_external_notification_job,
    push_event_job,
    sync_integration_job,
)
from app.workers.tasks.interview_tasks import (
    cascade_cancel_job,
    send_reminder_job,
)
from app.workers.tasks.notification_tasks import deliver_notification_job
from app.workers.tasks.oauth_tasks import refresh_oauth_tokens_cron
from app.workers.tasks.webhook_tasks import deliver_webhook_job

logger = logging.getLogger(__name__)


async def startup(ctx: dict) -> None:
    """Per-worker startup: configure logging, init Sentry, attach Redis handle."""
    configure_logging()
    init_sentry()
    logger.info("ARQ worker starting (env=%s)", settings.environment)


async def shutdown(ctx: dict) -> None:
    logger.info("ARQ worker shutting down")


class WorkerSettings:
    """Configuration object that arq reads. See arq.worker.Worker."""

    redis_settings = RedisSettings.from_dsn(settings.redis_url)
    functions: list = [
        refresh_oauth_tokens_cron,
        sync_integration_job,
        push_event_job,
        handle_external_notification_job,
        deliver_notification_job,
        deliver_webhook_job,
        send_reminder_job,
        cascade_cancel_job,
    ]
    cron_jobs = [
        cron(refresh_oauth_tokens_cron, minute=None, second=0, run_at_startup=False),
    ]
    on_startup = startup
    on_shutdown = shutdown
    # Conservative defaults; tune once real workload is in place.
    max_jobs = 10
    job_timeout = 300  # seconds
    keep_result = 3600
    health_check_interval = 30
