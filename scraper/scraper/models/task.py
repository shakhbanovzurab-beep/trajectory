"""Task payload + result models. Leaf — no I/O imports."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from scraper.enums import TaskKind

# Deterministic UUID5 namespace so that identical ``kind + dedup_key`` inputs
# always produce the same ``task_id`` — the primary idempotency guarantee.
_TASK_NAMESPACE = uuid.UUID("a6f8c4fe-1d2b-4f95-8b6d-5f1d6a3e7c10")


def _now() -> datetime:
    return datetime.now(tz=UTC)


def make_task_id(kind: TaskKind, dedup_key: str) -> str:
    """Return the deterministic UUID5 for a (kind, dedup_key) pair."""
    return str(uuid.uuid5(_TASK_NAMESPACE, f"{kind.value}:{dedup_key}"))


class TaskPayload(BaseModel):
    """The serialized work unit flowing through Redis Streams."""

    model_config = ConfigDict(use_enum_values=False)

    task_id: str
    kind: TaskKind
    dedup_key: str
    url: str
    attempt: int = 0
    enqueued_at: datetime = Field(default_factory=_now)
    parent_task_id: str | None = None
    context: dict[str, Any] = Field(default_factory=dict)

    @classmethod
    def build(
        cls,
        *,
        kind: TaskKind,
        dedup_key: str,
        url: str,
        parent_task_id: str | None = None,
        context: dict[str, Any] | None = None,
    ) -> TaskPayload:
        """Construct a payload with a deterministic ``task_id``."""
        return cls(
            task_id=make_task_id(kind, dedup_key),
            kind=kind,
            dedup_key=dedup_key,
            url=url,
            parent_task_id=parent_task_id,
            context=context or {},
        )


class TaskResult(BaseModel):
    """Outcome of one task — what a stage's ``handle`` returns."""

    task_id: str
    ok: bool
    next_kind: TaskKind | None = None
    error: str | None = None
