"""Side-job lifecycle service — create / update / transition + access guards."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from decimal import Decimal

from app.models.side_job import SideJob, SideJobInvitation
from app.models.side_job_assignment import SideJobApplication, SideJobAssignee
from app.models.side_job_submission import SideJobSubmission
from app.models.user import User
from app.models.wallet import EscrowTransaction
from app.schemas.side_job import SideJobCreate, SideJobUpdate
from app.services import escrow_service
from app.services import side_job_card_service
from app.services import side_job_events
from app.services import side_job_late_fee
from app.services import side_job_state as state
from app.services import side_job_templates as templates

logger = logging.getLogger(__name__)


def _resolve_template_requirements(data: SideJobCreate) -> dict:
    if data.submission_requirements is not None:
        return data.submission_requirements.model_dump()
    return templates.to_dict(templates.get_template(data.template))


def _build_compensation(data: SideJobCreate) -> dict:
    base = data.compensation.model_dump()
    if data.total_budget is not None and base.get("amount") is None:
        base["amount"] = float(data.total_budget)
    if data.currency:
        base["currency"] = data.currency
    return base


def _validate_named_mode(data: SideJobCreate) -> None:
    if data.mode == "named" and not data.student_id:
        raise HTTPException(400, "Для режима 'named' требуется student_id")
    if data.mode != "named" and data.student_id:
        raise HTTPException(400, "student_id допустим только в режиме 'named'")


async def create_side_job(
    db: AsyncSession,
    employer_id: str,
    data: SideJobCreate,
) -> SideJob:
    _validate_named_mode(data)
    job = SideJob(
        id=str(uuid.uuid4()),
        employer_id=employer_id,
        title=data.title,
        description=data.description,
        template=data.template,
        mode=data.mode,
        assignment_kind=data.assignment_kind,
        selection_mode=data.selection_mode,
        payment_rule=data.payment_rule,
        winner_count=data.winner_count,
        total_budget=data.total_budget,
        currency=data.currency,
        documentation_section=data.documentation_section,
        tool_requirements=[r.model_dump() for r in data.tool_requirements],
        submission_requirements=_resolve_template_requirements(data),
        deadline=data.deadline,
        compensation=_build_compensation(data),
        status="DRAFT",
        terms_version="2.0",
    )
    db.add(job)
    if data.mode == "named" and data.student_id:
        db.add(SideJobInvitation(
            side_job_id=job.id,
            student_id=data.student_id,
            status="pending",
        ))
    return job


async def update_side_job(
    db: AsyncSession,
    job: SideJob,
    data: SideJobUpdate,
) -> SideJob:
    if job.status not in ("DRAFT", "PUBLISHED"):
        raise HTTPException(400, "Изменять можно только черновик или опубликованную задачу")
    payload = data.model_dump(exclude_none=True)
    if "tool_requirements" in payload:
        payload["tool_requirements"] = [
            r.model_dump() if hasattr(r, "model_dump") else r for r in payload["tool_requirements"]
        ]
    if "submission_requirements" in payload:
        sr = payload["submission_requirements"]
        payload["submission_requirements"] = sr.model_dump() if hasattr(sr, "model_dump") else sr
    if "compensation" in payload:
        c = payload["compensation"]
        payload["compensation"] = c.model_dump() if hasattr(c, "model_dump") else c
    for field_name, value in payload.items():
        setattr(job, field_name, value)
    job.updated_at = datetime.now(timezone.utc)
    return job


async def _assign_from_invitation_or_application(db: AsyncSession, job: SideJob) -> None:
    inv = (
        await db.execute(
            select(SideJobInvitation).where(
                SideJobInvitation.side_job_id == job.id,
                SideJobInvitation.status == "accepted",
            )
        )
    ).scalar_one_or_none()
    if inv:
        job.assigned_student_id = inv.student_id
        return
    app = (
        await db.execute(
            select(SideJobApplication).where(
                SideJobApplication.side_job_id == job.id,
                SideJobApplication.status == "accepted",
            ).order_by(SideJobApplication.applied_at.asc())
        )
    ).scalars().first()
    if app:
        job.assigned_student_id = app.student_id


async def _has_active_hold(db: AsyncSession, job_id: str) -> bool:
    rows = await db.execute(
        select(EscrowTransaction).where(
            EscrowTransaction.side_job_id == job_id,
            EscrowTransaction.op_type == "hold",
            EscrowTransaction.status.in_(["pending", "succeeded"]),
        )
    )
    return rows.scalars().first() is not None


async def _ensure_publish_hold(db: AsyncSession, job: SideJob) -> None:
    """When publishing a job with budget — auto-hold the amount via escrow."""
    if job.total_budget is None or Decimal(job.total_budget) <= 0:
        return
    if await _has_active_hold(db, job.id):
        return
    try:
        await escrow_service.hold(
            db, job=job, employer_id=job.employer_id, amount=Decimal(job.total_budget),
        )
    except Exception as exc:
        logger.warning("Auto-hold failed for job %s: %s", job.id, exc)


async def _final_submissions_with_score(
    db: AsyncSession, job_id: str,
) -> list[SideJobSubmission]:
    rows = await db.execute(
        select(SideJobSubmission).where(
            SideJobSubmission.side_job_id == job_id,
            SideJobSubmission.is_final.is_(True),
        )
    )
    return [s for s in rows.scalars() if s.score is not None]


async def _contest_recipients(
    db: AsyncSession, job: SideJob, total: Decimal,
) -> list[tuple[str, Decimal]]:
    """Pick winners for contest jobs based on submission scores."""
    finals = await _final_submissions_with_score(db, job.id)
    if not finals:
        return []
    finals.sort(key=lambda s: (s.score or 0), reverse=True)
    if job.payment_rule == "single_winner":
        top = finals[0]
        return [(top.student_id, total)]
    if job.payment_rule == "split_top_n":
        top_n = finals[: max(1, job.winner_count)]
        share = (total / len(top_n)).quantize(Decimal("0.01"))
        return [(s.student_id, share) for s in top_n]
    if job.payment_rule == "equal_all_accepted":
        share = (total / len(finals)).quantize(Decimal("0.01"))
        return [(s.student_id, share) for s in finals]
    return [(finals[0].student_id, total)]


async def _build_payout_recipients(
    db: AsyncSession, job: SideJob,
) -> list[tuple[str, Decimal]]:
    """Distribute total_budget across recipients.

    - Contest mode → winner(s) by submission score (single / top-N / all).
    - Group mode → share_pct (equal fallback).
    - Individual → the assigned student.
    """
    if not job.total_budget:
        return []
    total = Decimal(job.total_budget)
    if job.selection_mode == "contest":
        return await _contest_recipients(db, job, total)
    rows = await db.execute(
        select(SideJobAssignee).where(
            SideJobAssignee.side_job_id == job.id,
            SideJobAssignee.left_at.is_(None),
        )
    )
    assignees = list(rows.scalars())
    if not assignees and job.assigned_student_id:
        return [(job.assigned_student_id, total)]
    if not assignees:
        return []
    weights = [(a.student_id, Decimal(a.share_pct or 0)) for a in assignees]
    weight_sum = sum(w for _, w in weights)
    if weight_sum <= 0:
        equal = (total / len(assignees)).quantize(Decimal("0.01"))
        return [(sid, equal) for sid, _ in weights]
    return [
        (sid, (total * w / weight_sum).quantize(Decimal("0.01")))
        for sid, w in weights
    ]


async def accept_with_options(
    db: AsyncSession,
    job: SideJob,
    *,
    discount_pct: float,
    new_deadline: datetime | None,
) -> SideJob:
    """Employer-side accept with optional compensation discount and deadline shift.

    `discount_pct` (0..100) reduces total_budget for this payout — used as
    compensation for late delivery while still rewarding the student.
    `new_deadline` is informational on top of the natural acceptance flow.
    """
    if discount_pct < 0 or discount_pct > 100:
        raise HTTPException(400, "Скидка должна быть в диапазоне 0–100%")
    if new_deadline is not None:
        job.deadline = new_deadline
    state.assert_transition(job.status, "ACCEPTED")
    job.status = "ACCEPTED"
    job.updated_at = datetime.now(timezone.utc)
    recipients = await _build_payout_recipients(db, job)
    if discount_pct > 0:
        factor = Decimal(1) - (Decimal(str(discount_pct)) / Decimal(100))
        recipients = [
            (sid, (amt * factor).quantize(Decimal("0.01"))) for sid, amt in recipients
        ]
    if recipients:
        try:
            await escrow_service.settle_with_fee(db, job=job, recipients=recipients)
            job.status = "PAID"
            job.updated_at = datetime.now(timezone.utc)
        except Exception as exc:
            logger.warning("Auto-settle failed for job %s: %s", job.id, exc)
    return job


async def _settle_on_accept(db: AsyncSession, job: SideJob) -> None:
    recipients = await _build_payout_recipients(db, job)
    if not recipients:
        return
    try:
        await escrow_service.settle_with_fee(db, job=job, recipients=recipients)
    except Exception as exc:
        logger.warning("Auto-settle failed for job %s: %s", job.id, exc)
        return
    job.status = "PAID"
    job.updated_at = datetime.now(timezone.utc)


async def transition(
    db: AsyncSession,
    job: SideJob,
    new_status: str,
) -> SideJob:
    state.assert_transition(job.status, new_status)
    job.status = new_status
    job.updated_at = datetime.now(timezone.utc)
    if new_status == "PUBLISHED":
        await _ensure_publish_hold(db, job)
    if new_status == "IN_PROGRESS":
        await _assign_from_invitation_or_application(db, job)
        await _ensure_primary_cards_on_start(db, job)
    if new_status == "REVISION":
        await side_job_card_service.sync_primary_column(
            db, job, "todo", actor_id=job.employer_id,
            assignee_id=job.assigned_student_id,
        )
    if new_status == "ACCEPTED":
        await _settle_on_accept(db, job)
    return job


async def _ensure_primary_cards_on_start(db: AsyncSession, job: SideJob) -> None:
    """When job enters active work, ensure a primary kanban card exists."""
    if job.selection_mode == "contest":
        rows = await db.execute(
            select(SideJobAssignee).where(
                SideJobAssignee.side_job_id == job.id,
                SideJobAssignee.left_at.is_(None),
            )
        )
        for assignee in rows.scalars():
            await side_job_card_service.ensure_primary_card(
                db, job, actor_id=job.employer_id, assignee_id=assignee.student_id,
            )
        return
    if job.assigned_student_id:
        await side_job_card_service.ensure_primary_card(
            db, job, actor_id=job.employer_id, assignee_id=job.assigned_student_id,
        )


async def respond_invitation(
    db: AsyncSession,
    job_id: str,
    student_id: str,
    accept: bool,
) -> SideJobInvitation:
    inv = (
        await db.execute(
            select(SideJobInvitation).where(
                SideJobInvitation.side_job_id == job_id,
                SideJobInvitation.student_id == student_id,
                SideJobInvitation.status == "pending",
            )
        )
    ).scalar_one_or_none()
    if not inv:
        raise HTTPException(404, "Приглашение не найдено или уже обработано")
    if accept:
        await _assert_student_not_blocked(db, student_id)
    inv.status = "accepted" if accept else "declined"
    inv.responded_at = datetime.now(timezone.utc)
    job = await get_job_or_404(db, job_id)
    if accept:
        await _attach_assignee(db, job_id, student_id)
        # Named (individual) jobs auto-start on both-signed — backfill the single
        # assignee so the handshake step has the student to bind to. Contest/group
        # jobs keep their own assignee list and must not be pinned to one student.
        if job.mode == "named" and job.assigned_student_id is None:
            job.assigned_student_id = student_id
    await _notify_invitation_response(db, job, student_id, accept)
    return inv


async def _notify_invitation_response(
    db: AsyncSession, job: SideJob, student_id: str, accept: bool,
) -> None:
    student = await db.get(User, student_id)
    who = student.name if student else "Студент"
    verb = "принял приглашение" if accept else "отклонил приглашение"
    await side_job_events.emit(
        db,
        job=job,
        kind="invitation_accepted" if accept else "invitation_declined",
        user_ids=[job.employer_id],
        title=f"{who} {verb}",
        body=f"«{job.title}»",
    )


async def _assert_student_not_blocked(db: AsyncSession, student_id: str) -> None:
    user = await db.get(User, student_id)
    if user is None or user.side_jobs_blocked_until is None:
        return
    until = user.side_jobs_blocked_until
    if until.tzinfo is None:
        until = until.replace(tzinfo=timezone.utc)
    if until > datetime.now(timezone.utc):
        raise HTTPException(
            403, "Аккаунт временно ограничен из-за повторных нарушений дедлайнов"
        )


async def _attach_assignee(db: AsyncSession, job_id: str, student_id: str) -> None:
    existing = (
        await db.execute(
            select(SideJobAssignee).where(
                SideJobAssignee.side_job_id == job_id,
                SideJobAssignee.student_id == student_id,
            )
        )
    ).scalar_one_or_none()
    if existing:
        return
    db.add(SideJobAssignee(side_job_id=job_id, student_id=student_id))


async def get_job_or_404(db: AsyncSession, job_id: str) -> SideJob:
    job = (await db.execute(select(SideJob).where(SideJob.id == job_id))).scalar_one_or_none()
    if not job:
        raise HTTPException(404, "Задача не найдена")
    return job


async def has_pending_invite(db: AsyncSession, job_id: str, user_id: str) -> bool:
    row = (
        await db.execute(
            select(SideJobInvitation).where(
                SideJobInvitation.side_job_id == job_id,
                SideJobInvitation.student_id == user_id,
                SideJobInvitation.status == "pending",
            )
        )
    ).scalar_one_or_none()
    return row is not None


async def has_active_invite(db: AsyncSession, job_id: str, user_id: str) -> bool:
    row = (
        await db.execute(
            select(SideJobInvitation).where(
                SideJobInvitation.side_job_id == job_id,
                SideJobInvitation.student_id == user_id,
                SideJobInvitation.status.in_(["pending", "accepted"]),
            )
        )
    ).scalar_one_or_none()
    return row is not None


async def is_assignee(db: AsyncSession, job_id: str, user_id: str) -> bool:
    row = (
        await db.execute(
            select(SideJobAssignee).where(
                SideJobAssignee.side_job_id == job_id,
                SideJobAssignee.student_id == user_id,
                SideJobAssignee.left_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    return row is not None


def _is_visible_open_job(job: SideJob) -> bool:
    return job.mode in ("open", "broadcast") and job.status in ("PUBLISHED", "MATCHING")


def assert_participant(
    job: SideJob,
    user_id: str,
    is_admin: bool = False,
    invited: bool = False,
    assignee: bool = False,
) -> None:
    """Raise 403 if the user is not employer / participant / invitee / assignee / admin."""
    if is_admin or job.employer_id == user_id or invited or assignee:
        return
    if job.assigned_student_id == user_id:
        return
    if _is_visible_open_job(job):
        return
    raise HTTPException(403, "Доступ запрещён")


def assert_employer(job: SideJob, user_id: str, is_admin: bool = False) -> None:
    if job.employer_id != user_id and not is_admin:
        raise HTTPException(403, "Требуется доступ работодателя")


async def assert_access(db: AsyncSession, job: SideJob, user) -> None:
    """Async helper that resolves invited/assignee flags and runs assert_participant."""
    is_admin = getattr(user, "is_admin", False)
    invited = await has_active_invite(db, job.id, user.id)
    assignee = await is_assignee(db, job.id, user.id)
    assert_participant(job, user.id, is_admin, invited=invited, assignee=assignee)


async def overdue_action(
    db: AsyncSession,
    job: SideJob,
    *,
    action: str,
    custom_discount_pct: float | None,
    revision_note: str | None,
    new_deadline: datetime | None,
) -> SideJob:
    """Employer one-click resolution for overdue jobs."""
    if not state.is_overdue(job):
        raise HTTPException(400, "Подработка не просрочена")
    if action == "accept_with_compensation":
        return await _overdue_accept(db, job, custom_discount_pct, new_deadline)
    if action == "request_revision":
        return await _overdue_revision(db, job, revision_note, new_deadline)
    if action == "refuse":
        return await _overdue_refuse(db, job)
    raise HTTPException(400, "Неизвестное действие")


async def _overdue_accept(
    db: AsyncSession,
    job: SideJob,
    custom_discount_pct: float | None,
    new_deadline: datetime | None,
) -> SideJob:
    if job.status not in ("REVIEW", "SUBMITTED", "IN_PROGRESS"):
        raise HTTPException(400, "Нельзя принять задачу из текущего статуса")
    if job.status == "IN_PROGRESS":
        await transition(db, job, "SUBMITTED")
    if job.status == "SUBMITTED":
        await transition(db, job, "REVIEW")
    discount = (
        custom_discount_pct
        if custom_discount_pct is not None
        else side_job_late_fee.calc_late_fee_pct(job)
    )
    return await accept_with_options(db, job, discount_pct=discount, new_deadline=new_deadline)


async def _overdue_revision(
    db: AsyncSession,
    job: SideJob,
    revision_note: str | None,
    new_deadline: datetime | None,
) -> SideJob:
    if job.status not in ("REVIEW", "SUBMITTED"):
        raise HTTPException(400, "На доработку отправляют сданную работу")
    if job.status == "SUBMITTED":
        await transition(db, job, "REVIEW")
    await transition(db, job, "REVISION")
    await transition(db, job, "IN_PROGRESS")
    if new_deadline is not None:
        job.deadline = new_deadline
    await side_job_card_service.sync_primary_column(
        db, job, "todo", actor_id=job.employer_id,
        assignee_id=job.assigned_student_id,
    )
    if job.assigned_student_id:
        await side_job_events.emit(
            db, job=job, kind="revision_requested",
            user_ids=[job.assigned_student_id],
            title="Работа отправлена на доработку",
            body=revision_note or job.title,
            note=revision_note,
        )
    return job


async def _overdue_refuse(db: AsyncSession, job: SideJob) -> SideJob:
    if state.is_terminal(job.status):
        raise HTTPException(400, "Задача уже закрыта")
    hold = await _find_active_hold(db, job.id)
    if hold is not None:
        await escrow_service.refund(db, job=job, amount=Decimal(hold.amount))
    await transition(db, job, "CANCELLED")
    await side_job_events.emit(
        db, job=job, kind="overdue_refused",
        user_ids=side_job_events.participants(job),
        title="Работодатель отказался от просроченной работы",
        body=job.title,
    )
    return job


async def _find_active_hold(db: AsyncSession, job_id: str) -> EscrowTransaction | None:
    rows = await db.execute(
        select(EscrowTransaction).where(
            EscrowTransaction.side_job_id == job_id,
            EscrowTransaction.op_type == "hold",
            EscrowTransaction.status == "succeeded",
        )
    )
    return rows.scalars().first()


async def student_archive(db: AsyncSession, job: SideJob, archived: bool) -> SideJob:
    if archived and not state.is_terminal(job.status) and job.status not in ("PAID", "RESOLVED"):
        raise HTTPException(400, "Архивировать можно только завершённые подработки")
    job.student_archived_at = datetime.now(timezone.utc) if archived else None
    job.updated_at = datetime.now(timezone.utc)
    return job
