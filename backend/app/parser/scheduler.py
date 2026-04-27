import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler

from app.config import settings
from app.parser.parser import run_cleanup_archived, run_parser
from app.tasks.vacancy_recheck import recheck_stale_vacancies

logger = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()


def _schedule_parsers() -> None:
    scheduler.add_job(
        run_parser, "interval", hours=settings.parse_interval_hours,
        id="vacancy_parser", replace_existing=True,
    )
    if settings.dsj_parse_enabled:
        from app.parser.dsj_parser import run_dsj_parser
        scheduler.add_job(
            run_dsj_parser, "interval",
            hours=settings.dsj_parse_interval_hours,
            id="dsj_vacancy_parser", replace_existing=True,
        )
        logger.info(
            "DSJ parser scheduled: every %d hours",
            settings.dsj_parse_interval_hours,
        )


def _schedule_daily_tasks() -> None:
    from app.tasks.subscription_reminders import send_expiry_reminders
    from app.tasks.vacancy_digest import send_vacancy_digest

    scheduler.add_job(
        send_expiry_reminders, "cron", hour=9, minute=0,
        id="subscription_reminders", replace_existing=True,
    )
    scheduler.add_job(
        send_vacancy_digest, "cron", hour=10, minute=0,
        id="vacancy_digest", replace_existing=True,
    )
    logger.info("Subscription reminders (09:00) and vacancy digest (10:00) scheduled")


def _schedule_vacancy_maintenance() -> None:
    scheduler.add_job(
        recheck_stale_vacancies, "cron", hour=3, minute=0,
        id="vacancy_recheck_stale", replace_existing=True,
    )
    scheduler.add_job(
        run_cleanup_archived, "cron", hour=4, minute=0,
        id="vacancy_cleanup_archived", replace_existing=True,
    )
    logger.info("Vacancy recheck (03:00) and archived cleanup (04:00) scheduled")


def _schedule_lms_jobs() -> None:
    from app.services.lms_grader_service import drain_queue_once

    scheduler.add_job(
        drain_queue_once, "interval", seconds=5,
        id="lms_grader_drain", replace_existing=True, max_instances=1,
    )
    logger.info("LMS grader worker scheduled: every 5 seconds")


def start_scheduler() -> None:
    _schedule_parsers()
    _schedule_daily_tasks()
    _schedule_vacancy_maintenance()
    _schedule_lms_jobs()
    scheduler.start()
    logger.info(
        "Scheduler started: HH every %d hours", settings.parse_interval_hours,
    )


def stop_scheduler() -> None:
    scheduler.shutdown(wait=False)
    logger.info("Scheduler stopped")
