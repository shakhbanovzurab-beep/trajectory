"""Stateless consumer: pulls tasks from each stage's stream and dispatches."""

from __future__ import annotations

import asyncio
import socket
import time
import uuid

import structlog

from scraper.config import Settings, load_settings
from scraper.core.checkpoint import CheckpointManager
from scraper.core.deduplicator import Deduplicator
from scraper.db.engine import session_factory
from scraper.enums import TaskKind, TaskStatus
from scraper.exceptions import NotFoundError
from scraper.http import AntiBotClient
from scraper.logging_setup import configure_logging, get_logger
from scraper.observability.health import HealthChecker
from scraper.observability.metrics import metrics
from scraper.observability.metrics_server import start_metrics_server, stop_metrics_server
from scraper.pipeline import build_registry
from scraper.pipeline.context import StageContext
from scraper.pipeline.stages import StageRegistry
from scraper.queue import QueueManager, StreamMessage
from scraper.queue.redis_conn import build_client as build_redis
from scraper.storage import S3Storage

logger = get_logger(__name__)


def _worker_id() -> str:
    """Stable-ish ID combining hostname + a short random suffix."""
    return f"{socket.gethostname()}-{uuid.uuid4().hex[:8]}"


class Worker:
    """Owns one HTTP client, one Redis client, N consumer coroutines."""

    def __init__(self) -> None:
        self._settings: Settings = load_settings()
        self._worker_id = _worker_id()
        self._redis = build_redis()
        self._queue = QueueManager(self._redis)
        self._storage = S3Storage()
        self._client = AntiBotClient()
        self._dedup = Deduplicator()
        self._checkpoints = CheckpointManager()
        self._registry: StageRegistry = build_registry(self._build_context())
        self._stop = asyncio.Event()
        self._runner = None

    async def run(self) -> None:
        """Start metrics, ensure groups, fan out one consumer per stage, run forever."""
        configure_logging()
        await self._queue.ensure_groups()
        health = HealthChecker(self._redis, self._storage)
        self._runner = await start_metrics_server(self._settings.metrics_port, health)
        tasks = [
            asyncio.create_task(self._consume_loop(kind))
            for kind in TaskKind
            for _ in range(self._settings.worker_concurrency)
        ]
        tasks.append(asyncio.create_task(self._reaper_loop()))
        tasks.append(asyncio.create_task(self._depth_loop()))
        try:
            await asyncio.gather(*tasks)
        finally:
            await self._shutdown()

    def request_stop(self) -> None:
        """Signal every loop to exit at the next iteration — used by signal handlers."""
        self._stop.set()

    def _build_context(self) -> StageContext:
        return StageContext(
            settings=self._settings,
            client=self._client,
            queue=self._queue,
            storage=self._storage,
            dedup=self._dedup,
            checkpoints=self._checkpoints,
            sessions=session_factory(),
            worker_id=self._worker_id,
        )

    async def _consume_loop(self, kind: TaskKind) -> None:
        while not self._stop.is_set():
            message = await self._queue.consume(kind, consumer=self._worker_id)
            if message is None:
                continue
            await self._dispatch(message)

    async def _dispatch(self, message: StreamMessage) -> None:
        payload = message.payload
        ctxvars = structlog.contextvars.bound_contextvars(
            task_id=payload.task_id, kind=payload.kind.value, dedup_key=payload.dedup_key,
        )
        metrics.worker_active_tasks.inc()
        started = time.perf_counter()
        try:
            with ctxvars:
                await self._registry[payload.kind].handle(payload)
        except NotFoundError as exc:
            await self._queue.ack(message)
            self._record_outcome(payload.kind, TaskStatus.COMPLETE, started)
            logger.warning("task.skipped", reason=str(exc))
        except Exception as exc:  # noqa: BLE001 — terminal failure → DLQ
            await self._queue.nack_to_dlq(message, error=str(exc)[:500])
            metrics.dlq_total.labels(kind=payload.kind.value).inc()
            self._record_outcome(payload.kind, TaskStatus.FAILED, started)
            logger.error("task.failed", error=str(exc))
        else:
            await self._queue.ack(message)
            self._record_outcome(payload.kind, TaskStatus.COMPLETE, started)
        finally:
            metrics.worker_active_tasks.dec()

    def _record_outcome(self, kind: TaskKind, status: TaskStatus, started: float) -> None:
        metrics.tasks_total.labels(kind=kind.value, status=status.value).inc()
        metrics.task_duration.labels(kind=kind.value).observe(time.perf_counter() - started)

    async def _reaper_loop(self) -> None:
        interval = self._settings.queue.reclaim_interval_s
        while not self._stop.is_set():
            for kind in TaskKind:
                reclaimed = await self._queue.reclaim_stale(kind, consumer=self._worker_id)
                for message in reclaimed:
                    await self._dispatch(message)
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=interval)
            except asyncio.TimeoutError:
                continue

    async def _depth_loop(self) -> None:
        while not self._stop.is_set():
            for kind in TaskKind:
                metrics.queue_depth.labels(stream=kind.value).set(await self._queue.depth(kind))
            metrics.proxy_pool_healthy.set(self._client.proxy_pool.healthy_count())
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=15)
            except asyncio.TimeoutError:
                continue

    async def _shutdown(self) -> None:
        await self._client.aclose()
        await self._redis.aclose()
        if self._runner is not None:
            await stop_metrics_server(self._runner)
