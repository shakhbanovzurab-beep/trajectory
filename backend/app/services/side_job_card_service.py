"""Side-job Kanban card CRUD + gap-friendly reorder."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job_card import (
    SideJobCard,
    SideJobCardComment,
    SideJobCardFile,
    SideJobCardLog,
)
from app.schemas.side_job_card import CardCreate, CardUpdate, CardReorder

VALID_COLUMNS = {"todo", "in_progress", "done"}
_GAP = 1024  # initial gap between positions


async def list_cards(db: AsyncSession, side_job_id: str) -> list[SideJobCard]:
    rows = await db.execute(
        select(SideJobCard)
        .where(SideJobCard.side_job_id == side_job_id)
        .order_by(SideJobCard.column_name, SideJobCard.position)
    )
    return list(rows.scalars())


async def create_card(
    db: AsyncSession,
    side_job_id: str,
    actor_id: str,
    data: CardCreate,
) -> SideJobCard:
    if data.column_name not in VALID_COLUMNS:
        raise HTTPException(400, f"Invalid column: {data.column_name}")
    position = await _tail_position(db, side_job_id, data.column_name)
    card = SideJobCard(
        side_job_id=side_job_id,
        column_name=data.column_name,
        position=position,
        title=data.title,
        description=data.description,
        checklist=[i.model_dump() for i in data.checklist],
        deadline=data.deadline,
        time_estimate_minutes=data.time_estimate_minutes,
        documentation_section=data.documentation_section,
        created_by=actor_id,
    )
    db.add(card)
    await db.flush()
    await _log(db, card.id, actor_id, "created", {})
    return card


async def update_card(
    db: AsyncSession,
    card: SideJobCard,
    actor_id: str,
    data: CardUpdate,
) -> SideJobCard:
    updates: dict = data.model_dump(exclude_none=True)
    col = updates.pop("column_name", None)
    if col is not None:
        if col not in VALID_COLUMNS:
            raise HTTPException(400, f"Invalid column: {col}")
        if col != card.column_name:
            if card.is_primary:
                raise HTTPException(400, "Главную карточку двигайте перетаскиванием")
            card.column_name = col
            card.position = await _tail_position(db, card.side_job_id, col)
    if "checklist" in updates:
        updates["checklist"] = [
            i if isinstance(i, dict) else i.model_dump() for i in updates["checklist"]
        ]
    for k, v in updates.items():
        setattr(card, k, v)
    card.updated_at = datetime.now(timezone.utc)
    await _log(db, card.id, actor_id, "updated", {"fields": list(updates.keys())})
    return card


async def reorder_card(
    db: AsyncSession,
    side_job_id: str,
    actor_id: str,
    data: CardReorder,
) -> SideJobCard:
    card = await get_card_or_404(db, data.card_id, side_job_id)
    if data.column_name not in VALID_COLUMNS:
        raise HTTPException(400, f"Invalid column: {data.column_name}")
    card.column_name = data.column_name
    card.position = await _mid_position(db, side_job_id, data.column_name, data.before_id, data.after_id)
    card.updated_at = datetime.now(timezone.utc)
    await _log(db, card.id, actor_id, "moved", {"column": data.column_name})
    return card


async def delete_card(db: AsyncSession, card: SideJobCard) -> None:
    if card.is_primary:
        raise HTTPException(400, "Главную карточку задачи нельзя удалить")
    await db.delete(card)


async def get_primary_card(
    db: AsyncSession,
    side_job_id: str,
    assignee_id: str | None = None,
) -> SideJobCard | None:
    stmt = select(SideJobCard).where(
        SideJobCard.side_job_id == side_job_id,
        SideJobCard.is_primary.is_(True),
    )
    if assignee_id is not None:
        stmt = stmt.where(SideJobCard.assignee_id == assignee_id)
    return (await db.execute(stmt)).scalar_one_or_none()


async def ensure_primary_card(
    db: AsyncSession,
    job,
    actor_id: str,
    *,
    assignee_id: str | None = None,
) -> SideJobCard:
    """Idempotently create a single primary card per (job, assignee)."""
    existing = await get_primary_card(db, job.id, assignee_id)
    if existing is not None:
        return existing
    position = await _tail_position(db, job.id, "todo")
    card = SideJobCard(
        side_job_id=job.id,
        column_name="todo",
        position=position,
        title=job.title,
        description=job.description,
        checklist=[],
        deadline=job.deadline,
        documentation_section=job.documentation_section,
        is_primary=True,
        assignee_id=assignee_id,
        created_by=actor_id,
    )
    db.add(card)
    await db.flush()
    await _log(db, card.id, actor_id, "primary_created", {"assignee_id": assignee_id})
    return card


async def sync_primary_column(
    db: AsyncSession,
    job,
    target_column: str,
    actor_id: str,
    *,
    assignee_id: str | None = None,
) -> SideJobCard | None:
    """Move the primary card to a column (used by FSM feedback, e.g. REVISION→todo)."""
    if target_column not in VALID_COLUMNS:
        raise HTTPException(400, f"Invalid column: {target_column}")
    card = await get_primary_card(db, job.id, assignee_id)
    if card is None or card.column_name == target_column:
        return card
    card.column_name = target_column
    card.position = await _tail_position(db, job.id, target_column)
    card.updated_at = datetime.now(timezone.utc)
    await _log(db, card.id, actor_id, "primary_synced", {"column": target_column})
    return card


async def add_file(
    db: AsyncSession,
    card: SideJobCard,
    actor_id: str,
    url: str,
    name: str,
) -> SideJobCardFile:
    version = await _next_file_version(db, card.id)
    f = SideJobCardFile(card_id=card.id, version=version, url=url, name=name, uploaded_by=actor_id)
    db.add(f)
    await db.flush()
    await _log(db, card.id, actor_id, "file_added", {"name": name, "version": version})
    return f


async def add_comment(
    db: AsyncSession,
    card: SideJobCard,
    actor_id: str,
    text: str,
) -> SideJobCardComment:
    c = SideJobCardComment(card_id=card.id, author_id=actor_id, text=text)
    db.add(c)
    await db.flush()
    return c


async def get_card_or_404(
    db: AsyncSession,
    card_id: int,
    side_job_id: str,
) -> SideJobCard:
    card = (await db.execute(
        select(SideJobCard).where(
            SideJobCard.id == card_id,
            SideJobCard.side_job_id == side_job_id,
        )
    )).scalar_one_or_none()
    if not card:
        raise HTTPException(404, "Card not found")
    return card


async def get_card_files(db: AsyncSession, card_id: int) -> list[SideJobCardFile]:
    rows = await db.execute(
        select(SideJobCardFile)
        .where(SideJobCardFile.card_id == card_id)
        .order_by(SideJobCardFile.version)
    )
    return list(rows.scalars())


async def get_card_comments(db: AsyncSession, card_id: int) -> list[SideJobCardComment]:
    rows = await db.execute(
        select(SideJobCardComment)
        .where(SideJobCardComment.card_id == card_id)
        .order_by(SideJobCardComment.created_at)
    )
    return list(rows.scalars())


async def get_card_log(db: AsyncSession, card_id: int) -> list[SideJobCardLog]:
    rows = await db.execute(
        select(SideJobCardLog)
        .where(SideJobCardLog.card_id == card_id)
        .order_by(SideJobCardLog.created_at)
    )
    return list(rows.scalars())


# ── private helpers ────────────────────────────────────────────────────────────

async def _tail_position(db: AsyncSession, side_job_id: str, col: str) -> int:
    rows = await db.execute(
        select(SideJobCard.position)
        .where(SideJobCard.side_job_id == side_job_id, SideJobCard.column_name == col)
        .order_by(SideJobCard.position.desc())
        .limit(1)
    )
    last = rows.scalar_one_or_none()
    return (last or 0) + _GAP


async def _mid_position(
    db: AsyncSession,
    side_job_id: str,
    col: str,
    before_id: int | None,
    after_id: int | None,
) -> int:
    before_pos = await _card_position(db, before_id, side_job_id) if before_id else 0
    after_pos = await _card_position(db, after_id, side_job_id) if after_id else None
    if after_pos is None:
        return (before_pos or 0) + _GAP
    return (before_pos + after_pos) // 2 or before_pos + _GAP


async def _card_position(db: AsyncSession, card_id: int, side_job_id: str) -> int:
    pos = (await db.execute(
        select(SideJobCard.position).where(
            SideJobCard.id == card_id,
            SideJobCard.side_job_id == side_job_id,
        )
    )).scalar_one_or_none()
    return pos or 0


async def _next_file_version(db: AsyncSession, card_id: int) -> int:
    rows = await db.execute(
        select(SideJobCardFile.version)
        .where(SideJobCardFile.card_id == card_id)
        .order_by(SideJobCardFile.version.desc())
        .limit(1)
    )
    last = rows.scalar_one_or_none()
    return (last or 0) + 1


async def _log(
    db: AsyncSession,
    card_id: int,
    actor_id: str,
    action: str,
    meta: dict,
) -> None:
    db.add(SideJobCardLog(card_id=card_id, actor_id=actor_id, action=action, meta=meta))
    await db.flush()
