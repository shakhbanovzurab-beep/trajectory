"""ARQ worker entrypoint."""

from arq.connections import RedisSettings

from app.config import get_settings
from app.workers.tasks.email_tasks import send_email


async def heartbeat(_: dict) -> str:
    """Health-task: чтобы воркер мог стартовать (ARQ требует ≥1 функции)."""
    return "ok"


async def startup(ctx: dict) -> None:
    ctx["settings"] = get_settings()


async def shutdown(ctx: dict) -> None:
    return None


class WorkerSettings:
    functions = [heartbeat, send_email]
    on_startup = startup
    on_shutdown = shutdown
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
