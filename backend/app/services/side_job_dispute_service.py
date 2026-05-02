"""Side-job disputes — file, list, resolve. Admin resolution triggers escrow ops."""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob
from app.models.side_job_dispute import SideJobDispute
from app.services import side_job_events, side_job_state as state


async def file_dispute(
    db: AsyncSession,
    *,
    job: SideJob,
    initiator_id: str,
    category: str,
    description: str,
    evidence_attachments: list[int],
) -> SideJobDispute:
    if not state.can_dispute(job.status):
        raise HTTPException(400, "Спор можно открыть только в активной задаче")
    if job.employer_id != initiator_id and job.assigned_student_id != initiator_id:
        raise HTTPException(403, "Открыть спор может только участник задачи")
    dispute = SideJobDispute(
        side_job_id=job.id,
        initiator_id=initiator_id,
        category=category,
        description=description,
        evidence_attachments=evidence_attachments,
        status="open",
    )
    db.add(dispute)
    if job.status not in ("DISPUTED", "ARBITRATION"):
        job.status = "DISPUTED"
        job.updated_at = datetime.now(timezone.utc)
    other_party = job.assigned_student_id if initiator_id == job.employer_id else job.employer_id
    audience = [u for u in (other_party,) if u]
    if audience:
        await side_job_events.emit(
            db,
            job=job,
            kind="dispute_opened",
            user_ids=audience,
            title=f"Открыт спор · {job.title[:60]}",
            body=description[:200],
        )
    return dispute


async def list_for_job(db: AsyncSession, job_id: str) -> list[SideJobDispute]:
    rows = await db.execute(
        select(SideJobDispute)
        .where(SideJobDispute.side_job_id == job_id)
        .order_by(SideJobDispute.created_at.asc())
    )
    return list(rows.scalars())


async def list_open(
    db: AsyncSession, *, limit: int = 50, offset: int = 0
) -> list[SideJobDispute]:
    rows = await db.execute(
        select(SideJobDispute)
        .where(SideJobDispute.status.in_(["open", "in_review"]))
        .order_by(SideJobDispute.created_at.asc())
        .limit(limit)
        .offset(offset)
    )
    return list(rows.scalars())


async def assign_admin(
    db: AsyncSession, *, dispute_id: int, admin_id: str
) -> SideJobDispute:
    dispute = await get_or_404(db, dispute_id)
    if dispute.status not in ("open", "in_review"):
        raise HTTPException(400, "Спор уже разрешён")
    dispute.assigned_admin_id = admin_id
    dispute.status = "in_review"
    return dispute


async def resolve(
    db: AsyncSession,
    *,
    dispute_id: int,
    admin_id: str,
    outcome: str,
    resolution_text: str,
    refund_amount: Decimal | None,
    job: SideJob | None = None,
) -> SideJobDispute:
    dispute = await get_or_404(db, dispute_id)
    if dispute.status == "resolved":
        raise HTTPException(400, "Спор уже разрешён")
    dispute.assigned_admin_id = admin_id
    dispute.resolution_outcome = outcome
    dispute.resolution_text = resolution_text
    dispute.status = "resolved"
    dispute.resolved_at = datetime.now(timezone.utc)
    _validate_refund_for_outcome(outcome, refund_amount)
    if job is not None:
        await side_job_events.emit(
            db,
            job=job,
            kind="dispute_resolved",
            user_ids=side_job_events.participants(job),
            title=f"Спор разрешён · {job.title[:60]}",
            body=f"Решение: {outcome}",
            note=resolution_text,
        )
    return dispute


def _validate_refund_for_outcome(outcome: str, amount: Decimal | None) -> None:
    if outcome in ("refund_full", "refund_partial") and (amount is None or amount <= 0):
        raise HTTPException(400, "Для возврата требуется сумма > 0")


async def get_or_404(db: AsyncSession, dispute_id: int) -> SideJobDispute:
    dispute = (
        await db.execute(select(SideJobDispute).where(SideJobDispute.id == dispute_id))
    ).scalar_one_or_none()
    if not dispute:
        raise HTTPException(404, "Спор не найден")
    return dispute
