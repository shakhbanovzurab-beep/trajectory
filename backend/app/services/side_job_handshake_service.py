"""НЭП handshake service — OTP request, document signing, verification."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob, SideJobHandshake, SideJobInvitation
from app.models.side_job_assignment import SideJobAssignee
from app.models.user import User
from app.services import digital_signature_service as sig
from app.services import side_job_card_service
from app.services import side_job_events
from app.services.digital_signature_service import SigningContext
from app.services.cache_service import cache_delete, cache_get, cache_set
from app.services.email_service import send_otp_code

logger = logging.getLogger(__name__)

_OTP_TTL = 600


def _otp_key(job_id: str, user_id: str) -> str:
    return f"handshake_otp:{job_id}:{user_id}"


async def request_otp(job: SideJob, user: User) -> None:
    otp = sig.generate_otp()
    await cache_set(_otp_key(job.id, user.id), otp, ttl=_OTP_TTL)
    sent = send_otp_code(user.email, user.name, otp, job.title)
    if not sent:
        logger.warning("SMTP not configured — OTP for %s job=%s: %s", user.email, job.id, otp)


async def _find_existing(
    db: AsyncSession, job_id: str, party: str
) -> SideJobHandshake | None:
    return (await db.execute(
        select(SideJobHandshake).where(
            SideJobHandshake.side_job_id == job_id,
            SideJobHandshake.party == party,
        )
    )).scalar_one_or_none()


def _assemble(
    job: SideJob,
    employer: User | None,
    student: User | None,
    party: str,
    signer: User,
    ip: str | None,
) -> SideJobHandshake:
    now = datetime.now(timezone.utc)
    ctx = SigningContext(
        job_id=job.id,
        job_title=job.title,
        job_description=job.description,
        employer_id=job.employer_id,
        employer_name=employer.name if employer else "",
        employer_email=employer.email if employer else "",
        student_id=job.assigned_student_id,
        student_name=student.name if student else "",
        student_email=student.email if student else "",
    )
    doc = sig.build_document(ctx, party, ip, now.isoformat())
    doc_hash = sig.hash_document(doc)
    return SideJobHandshake(
        side_job_id=job.id,
        party=party,
        accepted_at=now,
        ip=ip,
        terms_version=sig.TERMS_VERSION,
        terms_hash=doc_hash,
        document_hash=doc_hash,
        platform_signature=sig.sign_hash(doc_hash),
        signer_name=signer.name,
        signer_email=signer.email,
    )


_AUTO_START_FROM = {"DRAFT", "PUBLISHED", "MATCHING"}


async def _ensure_assignee(db: AsyncSession, job: SideJob) -> None:
    if not job.assigned_student_id:
        return
    existing = (await db.execute(
        select(SideJobAssignee).where(
            SideJobAssignee.side_job_id == job.id,
            SideJobAssignee.student_id == job.assigned_student_id,
            SideJobAssignee.left_at.is_(None),
        )
    )).scalar_one_or_none()
    if existing is None:
        db.add(SideJobAssignee(side_job_id=job.id, student_id=job.assigned_student_id))


async def _resolve_assigned_student(db: AsyncSession, job: SideJob) -> None:
    """Backfill assigned_student_id from an accepted invitation if it is missing."""
    if job.assigned_student_id:
        return
    inv = (await db.execute(
        select(SideJobInvitation.student_id).where(
            SideJobInvitation.side_job_id == job.id,
            SideJobInvitation.status == "accepted",
        )
    )).scalars().first()
    if inv:
        job.assigned_student_id = inv


async def _auto_start_when_both_signed(db: AsyncSession, job: SideJob) -> None:
    """If both parties signed, assignee is set, and FSM allows — jump to IN_PROGRESS."""
    rows = await db.execute(
        select(SideJobHandshake.party).where(SideJobHandshake.side_job_id == job.id)
    )
    parties = {p for p, in rows.all()}
    if not ({"employer", "student"} <= parties):
        return
    await _resolve_assigned_student(db, job)
    if not job.assigned_student_id:
        return
    if job.status not in _AUTO_START_FROM:
        return
    await _ensure_assignee(db, job)
    job.status = "IN_PROGRESS"
    job.updated_at = datetime.now(timezone.utc)
    await side_job_card_service.ensure_primary_card(
        db, job, actor_id=job.employer_id,
        assignee_id=job.assigned_student_id,
    )


async def _other_party_id(db: AsyncSession, job: SideJob, party: str) -> str | None:
    """The user who should be notified that `party` just signed."""
    if party == "student":
        return job.employer_id
    if job.assigned_student_id:
        return job.assigned_student_id
    inv = (await db.execute(
        select(SideJobInvitation).where(
            SideJobInvitation.side_job_id == job.id,
            SideJobInvitation.status.in_(("pending", "accepted")),
        )
    )).scalars().first()
    return inv.student_id if inv else None


async def _notify_signed(db: AsyncSession, job: SideJob, party: str) -> None:
    target = await _other_party_id(db, job, party)
    if not target:
        return
    title = "Работодатель подписал НЭП" if party == "employer" else "Студент подписал НЭП"
    await side_job_events.emit(
        db, job=job, kind="handshake_signed", user_ids=[target],
        title=title, body=f"«{job.title}»",
    )


async def record_employer_payment_signature(
    db: AsyncSession, job: SideJob, employer: User,
) -> SideJobHandshake:
    """Record the employer's НЭП at the moment of funding — взнос = подпись.

    Idempotent: the funding action itself is the legal acceptance, so no OTP
    step is required from the employer.
    """
    existing = await _find_existing(db, job.id, "employer")
    if existing:
        return existing
    student = await db.get(User, job.assigned_student_id) if job.assigned_student_id else None
    hs = _assemble(job, employer, student, "employer", employer, None)
    db.add(hs)
    await db.flush()
    return hs


async def sign(
    db: AsyncSession,
    job: SideJob,
    party: str,
    user: User,
    otp_code: str,
    ip: str | None,
) -> SideJobHandshake:
    stored = await cache_get(_otp_key(job.id, user.id))
    if stored is None or stored != otp_code:
        raise HTTPException(400, "Неверный или просроченный код подтверждения")

    existing = await _find_existing(db, job.id, party)
    if existing:
        await cache_delete(_otp_key(job.id, user.id))
        return existing

    employer = await db.get(User, job.employer_id)
    student = await db.get(User, job.assigned_student_id) if job.assigned_student_id else None
    hs = _assemble(job, employer, student, party, user, ip)
    db.add(hs)
    await db.flush()
    await cache_delete(_otp_key(job.id, user.id))
    await _auto_start_when_both_signed(db, job)
    await _notify_signed(db, job, party)
    return hs


async def get_handshakes(db: AsyncSession, job_id: str) -> list[SideJobHandshake]:
    rows = await db.execute(
        select(SideJobHandshake).where(SideJobHandshake.side_job_id == job_id)
    )
    return list(rows.scalars())


def both_signed(handshakes: list[SideJobHandshake]) -> bool:
    parties = {h.party for h in handshakes}
    return "employer" in parties and "student" in parties
