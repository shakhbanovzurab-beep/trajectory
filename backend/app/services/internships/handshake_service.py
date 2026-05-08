"""НЭП handshake for internship agreements — OTP and signed-document storage."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.internship import InternshipAgreement, InternshipHandshake
from app.models.user import User
from app.services import digital_signature_service as sig
from app.services.cache_service import cache_delete, cache_get, cache_set
from app.services.digital_signature_service import SigningContext
from app.services.email_service import send_otp_code

logger = logging.getLogger(__name__)

_OTP_TTL = 600


def _otp_key(agreement_id: str, user_id: str) -> str:
    return f"internship_otp:{agreement_id}:{user_id}"


async def request_otp(ag: InternshipAgreement, user: User) -> None:
    otp = sig.generate_otp()
    await cache_set(_otp_key(ag.id, user.id), otp, ttl=_OTP_TTL)
    title = f"Стажировка #{ag.id[:8]}"
    sent = send_otp_code(user.email, user.name, otp, title)
    if not sent:
        logger.warning(
            "SMTP not configured — internship OTP for %s ag=%s: %s",
            user.email, ag.id, otp,
        )


async def sign(
    db: AsyncSession,
    ag: InternshipAgreement,
    party: str,
    user: User,
    otp_code: str,
    ip: str | None,
) -> InternshipHandshake:
    stored = await cache_get(_otp_key(ag.id, user.id))
    if stored is None or stored != otp_code:
        raise HTTPException(400, "Неверный или просроченный код подтверждения")
    existing = await _find_existing(db, ag.id, party)
    if existing is not None:
        await cache_delete(_otp_key(ag.id, user.id))
        return existing
    student = await db.get(User, ag.student_id)
    company = await db.get(User, ag.company_user_id)
    hs = _assemble(ag, party, user, ip, student=student, company=company)
    db.add(hs)
    await db.flush()
    await cache_delete(_otp_key(ag.id, user.id))
    return hs


def _assemble(
    ag: InternshipAgreement,
    party: str,
    signer: User,
    ip: str | None,
    *,
    student: User | None,
    company: User | None,
) -> InternshipHandshake:
    now = datetime.now(timezone.utc)
    title = f"Стажировка {ag.starts_at.date()} — {ag.ends_at.date()}"
    description = (
        f"Соглашение о прохождении стажировки. Условия: {ag.payment_kind}; "
        f"оплата: {ag.payment_amount or 0} {ag.currency}."
    )
    ctx = SigningContext(
        job_id=ag.id,
        job_title=title,
        job_description=description,
        employer_id=ag.company_user_id,
        employer_name=company.name if company else "",
        employer_email=company.email if company else "",
        student_id=ag.student_id,
        student_name=student.name if student else "",
        student_email=student.email if student else "",
    )
    doc = sig.build_document(ctx, _to_legacy_party(party), ip, now.isoformat())
    doc_hash = sig.hash_document(doc)
    return InternshipHandshake(
        agreement_id=ag.id,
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


def _to_legacy_party(party: str) -> str:
    return "employer" if party == "company" else "student"


async def _find_existing(
    db: AsyncSession, agreement_id: str, party: str,
) -> InternshipHandshake | None:
    rows = await db.execute(
        select(InternshipHandshake).where(
            InternshipHandshake.agreement_id == agreement_id,
            InternshipHandshake.party == party,
        )
    )
    return rows.scalar_one_or_none()


def party_for_user(ag: InternshipAgreement, user: User) -> str:
    if user.id == ag.student_id:
        return "student"
    if user.id == ag.company_user_id:
        return "company"
    raise HTTPException(403, "Пользователь не является стороной соглашения")
