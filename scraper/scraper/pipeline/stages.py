"""Stage registry — maps :class:`TaskKind` to a handler instance."""

from __future__ import annotations

from typing import Protocol

from scraper.enums import TaskKind
from scraper.models.task import TaskPayload
from scraper.pipeline.context import StageContext
from scraper.pipeline.discovery import CategoryCrawler
from scraper.pipeline.fulltext import FulltextStage
from scraper.pipeline.metadata import MetadataStage
from scraper.pipeline.pdf import PdfStage


class Stage(Protocol):
    """Every handler shares the same shape: ``async handle(payload)``."""

    async def handle(self, payload: TaskPayload) -> None: ...


StageRegistry = dict[TaskKind, Stage]


def build_registry(ctx: StageContext) -> StageRegistry:
    """Build the kind→handler map. Called once per worker process."""
    return {
        TaskKind.DISCOVER_PAGE: CategoryCrawler(ctx),
        TaskKind.EXTRACT_METADATA: MetadataStage(ctx),
        TaskKind.EXTRACT_FULLTEXT: FulltextStage(ctx),
        TaskKind.DOWNLOAD_PDF: PdfStage(ctx),
    }
