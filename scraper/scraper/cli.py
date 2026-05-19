"""Entry points: ``scraper worker | seed | migrate | report | compact-index``."""

from __future__ import annotations

import asyncio
import signal
import subprocess
import sys
from pathlib import Path

import typer
import uvloop
from sqlalchemy import func, select

from scraper.config import load_settings
from scraper.core.checkpoint import CheckpointManager
from scraper.db.engine import session_factory
from scraper.db.orm import TaskLogRow
from scraper.logging_setup import configure_logging, get_logger
from scraper.queue import QueueManager
from scraper.queue.redis_conn import build_client as build_redis

app = typer.Typer(add_completion=False, no_args_is_help=True)
logger = get_logger("scraper.cli")


@app.command()
def worker() -> None:
    """Run a stateless worker process — scale horizontally by adding replicas."""
    configure_logging()
    asyncio.set_event_loop_policy(uvloop.EventLoopPolicy())
    from scraper.worker import Worker  # late import to keep CLI startup snappy

    w = Worker()
    loop = asyncio.new_event_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, w.request_stop)
    loop.run_until_complete(w.run())


@app.command()
def seed(
    category: str = typer.Option(None, help="Override the configured category."),
    pages: int = typer.Option(None, help="Cap number of new discovery tasks to emit."),
) -> None:
    """Enqueue discovery tasks for ``category`` starting after the saved checkpoint."""
    configure_logging()
    asyncio.run(_seed(category, pages))


@app.command()
def migrate() -> None:
    """``alembic upgrade head`` — apply every pending migration."""
    configure_logging()
    cwd = Path(__file__).resolve().parent.parent
    result = subprocess.run(  # noqa: S603 — args are fully static
        ["alembic", "upgrade", "head"], cwd=cwd, check=False,
    )
    sys.exit(result.returncode)


@app.command()
def report() -> None:
    """Aggregate ``task_log`` by (kind, status, error) — quick triage view."""
    configure_logging()
    asyncio.run(_report())


@app.command()
def watch(refresh: float = typer.Option(1.0, help="Refresh interval in seconds.")) -> None:
    """Live terminal dashboard: throughput, queue depth, recent articles."""
    from scraper.monitor import run_watch

    asyncio.run(run_watch(refresh_s=refresh))


@app.command(name="compact-index")
def compact_index() -> None:
    """Placeholder — merge today's NDJSON shards into ``all.ndjson``.

    Implementation lives in :mod:`scraper.storage.s3_storage` once we
    accumulate enough shards to justify the merge cost.
    """
    typer.echo("compact-index: not implemented in this revision")


async def _seed(category: str | None, pages: int | None) -> None:
    settings = load_settings()
    redis_client = build_redis()
    queue = QueueManager(redis_client)
    checkpoints = CheckpointManager()
    from scraper.core.orchestrator import Orchestrator

    orch = Orchestrator(settings, queue, checkpoints)
    try:
        emitted = await orch.seed(category=category, pages=pages)
        typer.echo(f"emitted {emitted} discovery tasks")
    finally:
        await redis_client.aclose()


async def _report() -> None:
    async with session_factory()() as session:
        stmt = (
            select(TaskLogRow.kind, TaskLogRow.status, func.count())
            .group_by(TaskLogRow.kind, TaskLogRow.status)
            .order_by(TaskLogRow.kind, TaskLogRow.status)
        )
        rows = (await session.execute(stmt)).all()
    for kind, status, count in rows:
        typer.echo(f"{kind:24s} {status:10s} {count}")


if __name__ == "__main__":
    app()
