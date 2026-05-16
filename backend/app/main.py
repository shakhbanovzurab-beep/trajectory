import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response as StarletteResponse

from app.config import settings
from app.api.router import api_router
from app.db_init import db_startup
from app.services.cache_service import init_redis, close_redis
from app.utils.logging_config import configure_logging
from app.utils.observability import init_prometheus, init_sentry
from app.utils.rate_limit import limiter

configure_logging()
init_sentry()

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Try DB setup with a timeout so the server starts even if DB is unreachable
    try:
        await asyncio.wait_for(db_startup(), timeout=180)
    except asyncio.TimeoutError:
        logger.error("Database setup timed out (180s) — DB may be unreachable. Server starting without DB init.")
    except Exception as e:
        logger.error("Database setup failed: %s. Server starting anyway.", e)
    try:
        from app.database import async_session
        from app.services.cloud_config_service import bootstrap_from_settings

        async with async_session() as _ccdb:
            await bootstrap_from_settings(_ccdb)
    except Exception as e:
        logger.warning("Cloud provider snapshot hydration failed: %s", e)
    await init_redis()
    try:
        from app.api.ws import _init_redis_pubsub

        await _init_redis_pubsub()
    except Exception as e:
        logger.error("Redis pubsub init failed: %s", e)
    # Initialize Pro-free flag from pricing_config so gating reflects
    # admin-set price=0 even before any /pricing request.
    try:
        from app.database import async_session
        from app.services.pricing_service import get_pricing as _get_pricing
        async with async_session() as _pdb:
            await _get_pricing(_pdb)
    except Exception as e:
        logger.error("Pricing preload failed: %s", e)
    # Parsers disabled — they consume uvicorn workers and cause 502s
    # start_scheduler()
    # asyncio.create_task(run_parser())
    yield
    # stop_scheduler()
    await close_redis()


_show_docs = settings.enable_docs

app = FastAPI(
    title="HH DS Analytics API",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs" if _show_docs else None,
    redoc_url="/redoc" if _show_docs else None,
)
app.state.limiter = limiter


@app.get("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}


@app.exception_handler(RateLimitExceeded)
async def _rate_limit_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=429,
        content={"detail": "Too many requests, try again later"},
    )

_cors_origins = [
    "https://trajectory.tech",
    "https://www.trajectory.tech",
    "https://hh.shakhbanov.org",
]
if settings.log_level == "DEBUG":
    _cors_origins += ["http://localhost:3000", "http://localhost:5173"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Requested-With"],
)

_CSP = "; ".join([
    "default-src 'self'",
    # Vite bundles inline runtime helpers and vendor scripts from trajectory.tech.
    # cdn.jsdelivr.net serves Monaco worker loader and the Pyodide runtime
    # (LMS in-browser Python). 'wasm-unsafe-eval' lets Pyodide compile its WASM.
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' "
    "https://telegram.org https://*.telegram.org https://cdn.jsdelivr.net",
    # Tailwind emits inline <style>; Radix UI injects animation styles.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    # Backend API, S3 bucket, LiveKit signaling, T-Bank gateway.
    "connect-src 'self' wss: https: blob:",
    "media-src 'self' blob: https:",
    "worker-src 'self' blob:",
    "frame-src 'self' https://securepay.tinkoff.ru https://oauth.telegram.org",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    # HTTPS-only for everything navigable.
    "upgrade-insecure-requests",
])


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response: StarletteResponse = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "camera=(), microphone=(), geolocation=(), payment=()"
        )
        # Content-Security-Policy applies only to browser-loaded HTML and
        # JSON the SPA consumes. Skip for /openapi.json + /docs so Swagger's
        # bundled assets keep loading in staging.
        if request.url.path not in {"/openapi.json", "/docs", "/redoc"}:
            response.headers["Content-Security-Policy"] = _CSP
        # Strict-Transport-Security: a year of HTTPS with subdomain coverage.
        # Safe because all public domains are HTTPS via certbot.
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )
        # Modern replacement for X-XSS-Protection; blocks cross-origin docs.
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
        response.headers["Cross-Origin-Resource-Policy"] = "same-site"
        return response


app.add_middleware(SecurityHeadersMiddleware)

app.include_router(api_router, prefix="/api")

init_prometheus(app)
