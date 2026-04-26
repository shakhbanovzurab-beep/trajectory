"""FastAPI entrypoint для Траектории."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.api import applications as applications_router
from app.api import auth as auth_router
from app.api import channels as channels_router
from app.api import email_verification as email_verification_router
from app.api import files as files_router
from app.api import global_search as global_search_router
from app.api import messaging as messaging_router
from app.api import oauth as oauth_router
from app.api import profiles as profiles_router
from app.api import recommendations as recommendations_router
from app.api import usernames as usernames_router
from app.api import vacancies as vacancies_router
from app.api import ws as ws_router
from app.config import get_settings
from app.services.http_client import close_shared_client, start_shared_client
from app.services.realtime import manager as realtime_manager


@asynccontextmanager
async def lifespan(_: FastAPI):
    start_shared_client()
    await realtime_manager.start_subscriber()
    try:
        yield
    finally:
        await realtime_manager.stop_subscriber()
        await close_shared_client()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Траектория API",
        version="0.1.0",
        debug=settings.debug,
        lifespan=lifespan,
    )
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_url],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/health", tags=["system"])
    async def health() -> dict[str, str]:
        return {"status": "ok", "env": settings.env}

    app.include_router(auth_router.router)
    app.include_router(email_verification_router.router)
    app.include_router(oauth_router.router)
    app.include_router(profiles_router.router)
    app.include_router(usernames_router.router)
    app.include_router(files_router.router)
    app.include_router(vacancies_router.router)
    app.include_router(applications_router.router)
    app.include_router(recommendations_router.router)
    app.include_router(messaging_router.router)
    app.include_router(channels_router.router)
    app.include_router(global_search_router.router)
    app.include_router(ws_router.router)
    return app


app = create_app()
