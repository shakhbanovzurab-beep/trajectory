"""aiohttp server exposing ``/metrics``, ``/healthz`` and ``/readyz``."""

from __future__ import annotations

from aiohttp import web
from prometheus_client import generate_latest

from scraper.logging_setup import get_logger
from scraper.observability.health import HealthChecker
from scraper.observability.metrics import metrics

logger = get_logger(__name__)


def build_app(health: HealthChecker | None) -> web.Application:
    """Construct the aiohttp app with metrics + health routes."""
    app = web.Application()
    app.router.add_get("/metrics", _metrics_handler)
    app.router.add_get("/healthz", _healthz_handler)
    app.router.add_get("/readyz", _build_readyz(health))
    return app


async def start_metrics_server(port: int, health: HealthChecker | None = None) -> web.AppRunner:
    """Start the server on ``port`` and return the runner used to stop it."""
    runner = web.AppRunner(build_app(health))
    await runner.setup()
    site = web.TCPSite(runner, "0.0.0.0", port)  # noqa: S104 — container surface
    await site.start()
    logger.info("metrics.server.started", port=port)
    return runner


async def stop_metrics_server(runner: web.AppRunner) -> None:
    """Shut the metrics server down gracefully."""
    await runner.cleanup()
    logger.info("metrics.server.stopped")


async def _metrics_handler(_request: web.Request) -> web.Response:
    body = generate_latest(metrics.registry)
    return web.Response(body=body, content_type="text/plain", charset="utf-8")


async def _healthz_handler(_request: web.Request) -> web.Response:
    return web.json_response({"status": "ok"})


def _build_readyz(health: HealthChecker | None):
    async def handler(_request: web.Request) -> web.Response:
        if health is None:
            return web.json_response({"status": "ok", "probes": {}})
        probes = await health.ready()
        ok = all(p.ok for p in probes.values())
        body = {
            "status": "ok" if ok else "degraded",
            "probes": {name: {"ok": p.ok, "detail": p.detail} for name, p in probes.items()},
        }
        return web.json_response(body, status=200 if ok else 503)

    return handler
