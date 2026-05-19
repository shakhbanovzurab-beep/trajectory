"""Shared dependencies passed to every stage handler.

A single :class:`StageContext` instance is constructed once per worker process
and reused — keeps stage classes thin and easy to test in isolation.
"""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import async_sessionmaker, AsyncSession

from scraper.config import Settings
from scraper.core.checkpoint import CheckpointManager
from scraper.core.deduplicator import Deduplicator
from scraper.http import AntiBotClient
from scraper.queue import QueueManager
from scraper.storage import S3Storage


@dataclass(frozen=True)
class StageContext:
    """Bundle of services every stage handler needs."""

    settings: Settings
    client: AntiBotClient
    queue: QueueManager
    storage: S3Storage
    dedup: Deduplicator
    checkpoints: CheckpointManager
    sessions: async_sessionmaker[AsyncSession]
    worker_id: str
