"""FastAPI entrypoint для Траектории."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import applications as applications_router
from app.api import auth as auth_router
from app.api import email_verification as email_verification_router
from app.api import files as files_router
from app.api import oauth as oauth_router
from app.api import profiles as profiles_router
from app.api import recommendations as recommendations_router
from app.api import usernames as usernames_router
from app.api import vacancies as vacancies_router
from app.config import get_settings


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Траектория API",
        version="0.1.0",
        debug=settings.debug,
        lifespan=lifespan,
    )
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
    return app


app = create_app()
