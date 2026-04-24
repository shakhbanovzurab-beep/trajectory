"""ARQ worker entrypoint. Пока — пустой набор функций-заглушек."""

from arq.connections import RedisSettings

from app.config import get_settings


async def startup(ctx: dict) -> None:
    ctx["settings"] = get_settings()


async def shutdown(ctx: dict) -> None:
    return None


class WorkerSettings:
    functions: list = []
    on_startup = startup
    on_shutdown = shutdown

    @classmethod
    def redis_settings(cls) -> RedisSettings:
        return RedisSettings.from_dsn(get_settings().redis_url)
