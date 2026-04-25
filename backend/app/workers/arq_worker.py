"""ARQ worker entrypoint."""

from arq.connections import RedisSettings

from app.config import get_settings


async def heartbeat(_: dict) -> str:
    """Заглушка: чтобы воркер мог стартовать (ARQ требует ≥1 функции)."""
    return "ok"


async def startup(ctx: dict) -> None:
    ctx["settings"] = get_settings()


async def shutdown(ctx: dict) -> None:
    return None


class WorkerSettings:
    functions = [heartbeat]
    on_startup = startup
    on_shutdown = shutdown
    redis_settings = RedisSettings.from_dsn(get_settings().redis_url)
