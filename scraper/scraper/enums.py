"""Enumerations shared across the scraper. Leaf module — no imports from the package."""

from __future__ import annotations

from enum import StrEnum


class TaskKind(StrEnum):
    """Pipeline stage a task belongs to. Also names its Redis stream."""

    DISCOVER_PAGE = "discover_page"
    EXTRACT_METADATA = "extract_metadata"
    EXTRACT_FULLTEXT = "extract_fulltext"
    DOWNLOAD_PDF = "download_pdf"


class TaskStatus(StrEnum):
    """Lifecycle of a task as recorded in the ``task_log`` table."""

    QUEUED = "queued"
    RUNNING = "running"
    COMPLETE = "complete"
    FAILED = "failed"
    DLQ = "dlq"


class ArticleStatus(StrEnum):
    """How far an article has progressed through the pipeline."""

    PENDING = "pending"
    METADATA = "metadata"
    FULLTEXT = "fulltext"
    COMPLETE = "complete"
    FAILED = "failed"


# Stage ordering: maps a finished stage to the kind it should enqueue next.
NEXT_KIND: dict[TaskKind, TaskKind | None] = {
    TaskKind.DISCOVER_PAGE: TaskKind.EXTRACT_METADATA,
    TaskKind.EXTRACT_METADATA: TaskKind.EXTRACT_FULLTEXT,
    TaskKind.EXTRACT_FULLTEXT: TaskKind.DOWNLOAD_PDF,
    TaskKind.DOWNLOAD_PDF: None,
}
