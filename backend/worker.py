"""Standalone scheduler worker — runs APScheduler without uvicorn.

Starts all background jobs (parser, digests, reminders) in a separate
process so they never compete with API workers for the event loop.
"""
import asyncio
import logging

from app.config import settings
from app.db_init import db_startup
from app.services.cache_service import close_redis, init_redis
from app.utils.logging_config import configure_logging
from app.utils.observability import init_sentry

configure_logging()
init_sentry()

logger = logging.getLogger(__name__)


async def _main() -> None:
    logger.info("Worker: starting up")

    try:
        await asyncio.wait_for(db_startup(), timeout=180)
    except asyncio.TimeoutError:
        logger.error("Worker: DB setup timed out — continuing anyway")
    except Exception as exc:
        logger.error("Worker: DB setup failed: %s — continuing anyway", exc)

    # Hydrate cloud provider snapshot so init_redis picks the active cache
    # (Valkey/Redis) the same way the API process does.
    try:
        from app.database import async_session
        from app.services.cloud_config_service import bootstrap_from_settings

        async with async_session() as _ccdb:
            await bootstrap_from_settings(_ccdb)
    except Exception as exc:  # noqa: BLE001
        logger.warning("Worker: cloud config hydration failed: %s", exc)

    await init_redis()

    from app.parser.scheduler import start_scheduler
    start_scheduler()
    logger.info("Worker: scheduler started (HH every %dh)", settings.parse_interval_hours)

    # Run parsers immediately so data is fresh on first deploy
    # (otherwise first run waits up to parse_interval_hours)
    asyncio.create_task(_initial_parse())

    try:
        await asyncio.Event().wait()
    finally:
        from app.parser.scheduler import stop_scheduler
        stop_scheduler()
        await close_redis()
        logger.info("Worker: shut down cleanly")


async def _initial_parse() -> None:
    from app.parser.parser import run_parser
    logger.info("Worker: running initial HH parse")
    try:
        await run_parser()
    except Exception as exc:
        logger.error("Worker: initial HH parse failed: %s", exc)

    if settings.dsj_parse_enabled:
        from app.parser.dsj_parser import run_dsj_parser
        logger.info("Worker: running initial DSJ parse")
        try:
            await run_dsj_parser()
        except Exception as exc:
            logger.error("Worker: initial DSJ parse failed: %s", exc)


if __name__ == "__main__":
    asyncio.run(_main())
