"""Sentry + Prometheus wiring.

Both are opt-in: Sentry activates when SENTRY_DSN is set, Prometheus when
EXPORT_METRICS=true. That keeps development and tests clean while letting
staging/prod turn them on via env.
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI

from app.config import settings

logger = logging.getLogger(__name__)

_SUPPRESSED_STATUS = frozenset({401, 402, 403, 404, 422, 429})


def _skip_client_errors(event: dict, hint: dict) -> dict | None:
    """Drop routine 4xx HTTPExceptions from Sentry to cut noise."""
    exc_info = hint.get("exc_info")
    if not exc_info:
        return event
    exc_value = exc_info[1]
    status = getattr(exc_value, "status_code", None)
    if status in _SUPPRESSED_STATUS:
        return None
    return event


def init_sentry() -> None:
    """Initialize Sentry SDK if SENTRY_DSN is configured."""
    if not settings.sentry_dsn:
        logger.info("Sentry disabled: SENTRY_DSN not set")
        return
    try:
        import sentry_sdk
        from sentry_sdk.integrations.asyncio import AsyncioIntegration
        from sentry_sdk.integrations.fastapi import FastApiIntegration
        from sentry_sdk.integrations.redis import RedisIntegration
        from sentry_sdk.integrations.sqlalchemy import SqlalchemyIntegration
        from sentry_sdk.integrations.starlette import StarletteIntegration
    except ImportError as exc:
        logger.warning("Sentry not installed: %s", exc)
        return

    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        environment=settings.environment,
        release=settings.release_version or None,
        traces_sample_rate=settings.sentry_traces_sample_rate,
        send_default_pii=False,
        integrations=[
            StarletteIntegration(transaction_style="endpoint"),
            FastApiIntegration(transaction_style="endpoint"),
            SqlalchemyIntegration(),
            RedisIntegration(),
            AsyncioIntegration(),
        ],
        before_send=_skip_client_errors,
    )
    logger.info("Sentry initialized: env=%s", settings.environment)


def _metrics_allowed(_scope: Any, _info: Any) -> bool:
    """Hook reserved for future allow-list guard on /metrics."""
    return True


def init_prometheus(app: FastAPI) -> None:
    """Expose /metrics when EXPORT_METRICS is enabled."""
    if not settings.export_metrics:
        return
    try:
        from prometheus_fastapi_instrumentator import Instrumentator
    except ImportError as exc:
        logger.warning("Prometheus instrumentator not installed: %s", exc)
        return

    Instrumentator(
        should_group_status_codes=True,
        should_ignore_untemplated=True,
        excluded_handlers=[r"/api/health.*", r"/metrics"],
    ).instrument(app).expose(
        app,
        endpoint="/metrics",
        include_in_schema=False,
    )
    logger.info("Prometheus /metrics exposed")
