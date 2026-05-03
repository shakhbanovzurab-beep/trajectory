"""Admin endpoints for side-jobs — list, dispute queue, override state, resolve."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.notification import AuditLogEntry
from app.models.side_job import SideJob
from app.models.side_job_dispute import SideJobDispute
from app.models.wallet import EscrowTransaction
from app.models.user import User
from app.schemas.side_job import (
    AdminForceState,
    DisputeOut,
    DisputeResolve,
    SideJobOut,
)
from app.services import audit_log_service
from app.services import escrow_service
from app.services import side_job_dispute_service as disp_svc
from app.services import side_job_service as job_svc
from app.services import side_job_state as state
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/admin/side-jobs", tags=["admin-side-jobs"])


def _require_admin(user: User) -> None:
    if not getattr(user, "is_admin", False):
        raise HTTPException(403, "Требуется администратор")


def _client_ip(request: Request) -> str | None:
    if request.client:
        return request.client.host
    return None


@router.get("", response_model=list[SideJobOut])
async def admin_list_jobs(
    status: str | None = Query(None),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SideJob]:
    _require_admin(user)
    stmt = select(SideJob)
    if status:
        stmt = stmt.where(SideJob.status == status)
    stmt = stmt.order_by(SideJob.created_at.desc()).limit(limit).offset(offset)
    rows = await db.execute(stmt)
    return list(rows.scalars())


@router.get("/disputes", response_model=list[DisputeOut])
async def admin_list_disputes(
    only_open: bool = Query(True),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SideJobDispute]:
    _require_admin(user)
    if only_open:
        return await disp_svc.list_open(db, limit=limit, offset=offset)
    rows = await db.execute(
        select(SideJobDispute)
        .order_by(SideJobDispute.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(rows.scalars())


@router.post("/disputes/{dispute_id}/assign", response_model=DisputeOut)
async def admin_assign_dispute(
    dispute_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobDispute:
    _require_admin(user)
    dispute = await disp_svc.assign_admin(db, dispute_id=dispute_id, admin_id=user.id)
    await db.commit()
    await db.refresh(dispute)
    return dispute


async def _apply_resolution_outcome(
    db: AsyncSession, job: SideJob, outcome: str, refund_amount: Decimal | None
) -> None:
    if outcome == "refund_full":
        await escrow_service.refund(db, job=job, amount=job.total_budget or Decimal("0"))
    elif outcome == "refund_partial" and refund_amount is not None:
        await escrow_service.refund(db, job=job, amount=refund_amount)
    elif outcome == "pay_in_full" and job.assigned_student_id and job.total_budget:
        await escrow_service.capture(
            db, job=job, recipients=[(job.assigned_student_id, job.total_budget)]
        )


@router.post("/disputes/{dispute_id}/resolve", response_model=DisputeOut)
async def admin_resolve_dispute(
    request: Request,
    dispute_id: int,
    body: DisputeResolve,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobDispute:
    _require_admin(user)
    dispute_pre = await disp_svc.get_or_404(db, dispute_id)
    job = await job_svc.get_job_or_404(db, dispute_pre.side_job_id)
    dispute = await disp_svc.resolve(
        db,
        dispute_id=dispute_id,
        admin_id=user.id,
        outcome=body.resolution_outcome,
        resolution_text=body.resolution_text,
        refund_amount=body.refund_amount,
        job=job,
    )
    await _apply_resolution_outcome(db, job, body.resolution_outcome, body.refund_amount)
    if not state.is_terminal(job.status):
        job.status = "RESOLVED"
    await audit_log_service.record(
        db,
        actor_id=user.id,
        actor_role="admin",
        side_job_id=job.id,
        action="dispute.resolve",
        after={
            "outcome": body.resolution_outcome,
            "refund": str(body.refund_amount) if body.refund_amount else None,
        },
        ip=_client_ip(request),
    )
    await db.commit()
    await db.refresh(dispute)
    return dispute


@router.get("/audit", response_model=list[dict])
async def admin_audit_log(
    job_id: str | None = Query(None),
    actor_id: str | None = Query(None),
    action: str | None = Query(None),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    _require_admin(user)
    stmt = select(AuditLogEntry).order_by(AuditLogEntry.created_at.desc())
    if job_id:
        stmt = stmt.where(AuditLogEntry.side_job_id == job_id)
    if actor_id:
        stmt = stmt.where(AuditLogEntry.actor_id == actor_id)
    if action:
        stmt = stmt.where(AuditLogEntry.action == action)
    rows = await db.execute(stmt.limit(limit).offset(offset))
    return [
        {
            "id": e.id,
            "actor_id": e.actor_id,
            "actor_role": e.actor_role,
            "side_job_id": e.side_job_id,
            "action": e.action,
            "before": e.before,
            "after": e.after,
            "ip": str(e.ip) if e.ip else None,
            "created_at": e.created_at.isoformat(),
        }
        for e in rows.scalars()
    ]


def _avg_resolution_minutes(disputes: list[SideJobDispute]) -> float | None:
    deltas = [
        (d.resolved_at - d.created_at).total_seconds() / 60
        for d in disputes
        if d.resolved_at and d.created_at
    ]
    if not deltas:
        return None
    return round(sum(deltas) / len(deltas), 1)


@router.get("/dashboard", response_model=dict)
async def admin_dashboard(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    _require_admin(user)
    open_q = await db.execute(
        select(func.count()).select_from(SideJobDispute).where(
            SideJobDispute.status.in_(["open", "in_review"])
        )
    )
    arb_q = await db.execute(
        select(func.count()).select_from(SideJob).where(SideJob.status == "ARBITRATION")
    )
    cutoff = datetime.now(timezone.utc) - timedelta(days=30)
    resolved_q = await db.execute(
        select(SideJobDispute).where(
            SideJobDispute.status == "resolved",
            SideJobDispute.resolved_at >= cutoff,
        )
    )
    resolved = list(resolved_q.scalars())
    refund_q = await db.execute(
        select(func.coalesce(func.sum(EscrowTransaction.amount), 0)).where(
            EscrowTransaction.op_type == "refund",
            EscrowTransaction.status == "succeeded",
            EscrowTransaction.created_at >= cutoff,
        )
    )
    risky_q = await db.execute(
        select(func.count()).select_from(SideJob).where(SideJob.risk_score >= 50)
    )
    return {
        "open_disputes": int(open_q.scalar_one() or 0),
        "in_arbitration": int(arb_q.scalar_one() or 0),
        "avg_resolution_minutes_30d": _avg_resolution_minutes(resolved),
        "refund_volume_30d": float(refund_q.scalar_one() or 0),
        "risky_jobs": int(risky_q.scalar_one() or 0),
    }


@router.post("/{job_id}/force-state", response_model=SideJobOut)
async def admin_force_state(
    request: Request,
    job_id: str,
    body: AdminForceState,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    _require_admin(user)
    job = await job_svc.get_job_or_404(db, job_id)
    before = {"status": job.status}
    job.status = body.new_status
    await audit_log_service.record(
        db,
        actor_id=user.id,
        actor_role="admin",
        side_job_id=job.id,
        action="job.force_state",
        before=before,
        after={"status": body.new_status, "reason": body.reason},
        ip=_client_ip(request),
    )
    await db.commit()
    await db.refresh(job)
    return job
