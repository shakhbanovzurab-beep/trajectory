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

from arq.cron import cron

from app.config import settings
from app.utils.logging_config import configure_logging
from app.utils.observability import init_sentry
from app.workers.queue import build_redis_settings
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
from app.workers.tasks.side_job_tasks import (
    side_job_deadline_24h_reminder,
    side_job_deadline_overdue,
)
from app.workers.tasks.ml_training_tasks import ml_weekly_training
from app.workers.tasks.recsys_tasks import recsys_weekly_retrain
from app.workers.tasks.internship_tasks import (
    generate_trajectory_job,
    internship_completion_sweeper,
    internship_match_recompute,
    internship_pre_start_reminder,
)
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

    redis_settings = build_redis_settings()
    functions: list = [
        refresh_oauth_tokens_cron,
        sync_integration_job,
        push_event_job,
        handle_external_notification_job,
        deliver_notification_job,
        deliver_webhook_job,
        send_reminder_job,
        cascade_cancel_job,
        side_job_deadline_24h_reminder,
        side_job_deadline_overdue,
        ml_weekly_training,
        recsys_weekly_retrain,
        internship_pre_start_reminder,
        internship_completion_sweeper,
        internship_match_recompute,
        generate_trajectory_job,
    ]
    cron_jobs = [
        cron(refresh_oauth_tokens_cron, minute=None, second=0, run_at_startup=False),
        cron(side_job_deadline_24h_reminder, minute={0, 15, 30, 45}, second=0),
        cron(side_job_deadline_overdue, minute=0, second=0),
        cron(ml_weekly_training, weekday=6, hour=3, minute=0, second=0),
        cron(recsys_weekly_retrain, weekday=6, hour=4, minute=0, second=0),
        cron(internship_pre_start_reminder, minute=0, second=0),
        cron(internship_completion_sweeper, minute=0, second=0),
        cron(internship_match_recompute, hour=2, minute=0, second=0),
    ]
    on_startup = startup
    on_shutdown = shutdown
    # Conservative defaults; tune once real workload is in place.
    max_jobs = 10
    job_timeout = 300  # seconds
    keep_result = 3600
    health_check_interval = 30
