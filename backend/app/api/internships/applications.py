"""Application endpoints — submit, withdraw, accept, reject, list."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.internship import (
    AgreementOut,
    ApplicationCreate,
    ApplicationOut,
    ApplicationReject,
)
from app.services.auth_service import get_current_user
from app.services.internships import (
    application_service as app_svc,
    notification_service as notif,
    period_service,
)

router = APIRouter(prefix="/internships/applications", tags=["internships"])


def _client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None


@router.post("", response_model=ApplicationOut, status_code=201)
async def submit_application(
    body: ApplicationCreate,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ApplicationOut:
    period = await period_service.get_current_active(db)
    if period is None:
        raise HTTPException(409, "Активного периода нет")
    app = await app_svc.submit(
        db,
        period=period,
        actor=user,
        counterparty_id=body.counterparty_id,
        direction=body.direction,
        cover_note=body.cover_note,
        payment_kind=body.payment_kind,
        payment_amount=body.payment_amount,
        ip=_client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    await db.commit()
    await db.refresh(app)
    counterparty = await db.get(
        User,
        app.company_user_id if not user.is_employer else app.student_id,
    )
    if counterparty is not None:
        await _fire_submission_notification(db, user, counterparty, app)
        await db.commit()
    return ApplicationOut.model_validate(app)


@router.post("/{application_id}/withdraw", status_code=204)
async def withdraw_application(
    application_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    app = await app_svc.get_or_404(db, application_id)
    app_svc.assert_visibility(app, user)
    await app_svc.withdraw(db, app, user)
    await db.commit()


@router.post("/{application_id}/accept", response_model=AgreementOut)
async def accept_application(
    application_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AgreementOut:
    app = await app_svc.get_or_404(db, application_id)
    app_svc.assert_visibility(app, user)
    period = await period_service.get_or_404(db, app.period_id)
    agreement = await app_svc.accept(db, app, user, period=period)
    await db.commit()
    await db.refresh(agreement)
    student = await db.get(User, app.student_id)
    company = await db.get(User, app.company_user_id)
    if student is not None and company is not None:
        await notif.notify_application_decision(
            db,
            student_id=student.id,
            student_email=student.email,
            student_name=student.name,
            company_name=company.name,
            accepted=True,
        )
        await db.commit()
    return AgreementOut.model_validate(agreement)


@router.post("/{application_id}/reject", status_code=204)
async def reject_application(
    application_id: str,
    body: ApplicationReject,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    app = await app_svc.get_or_404(db, application_id)
    app_svc.assert_visibility(app, user)
    await app_svc.reject(db, app, user, rejection_reason=body.rejection_reason)
    await db.commit()
    student = await db.get(User, app.student_id)
    company = await db.get(User, app.company_user_id)
    if student is not None and company is not None:
        await notif.notify_application_decision(
            db,
            student_id=student.id,
            student_email=student.email,
            student_name=student.name,
            company_name=company.name,
            accepted=False,
            rejection_reason=body.rejection_reason,
        )
        await db.commit()


@router.get("/me", response_model=list[ApplicationOut])
async def list_my_applications(
    period_id: str | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ApplicationOut]:
    apps = await app_svc.list_for_user(db, user=user, period_id=period_id)
    return [await _enrich(db, a, user) for a in apps]


async def _enrich(
    db: AsyncSession, app, viewer: User,
) -> ApplicationOut:
    counterparty_id = (
        app.company_user_id if not viewer.is_employer else app.student_id
    )
    counterparty = await db.get(User, counterparty_id) if counterparty_id else None
    out = ApplicationOut.model_validate(app)
    out.counterparty_id = counterparty_id
    out.counterparty_name = await _display_name(db, counterparty)
    out.counterparty_avatar_url = (
        counterparty.avatar_url if counterparty else None
    )
    return out


async def _display_name(db: AsyncSession, user: User | None) -> str | None:
    if user is None:
        return None
    if not user.is_employer:
        return user.name
    from app.models.construction_employer_profile import ConstructionEmployerProfile

    profile = await db.get(ConstructionEmployerProfile, user.id)
    if profile is None:
        return user.name
    return profile.brand_name or profile.legal_name or user.name


async def _fire_submission_notification(
    db: AsyncSession, actor: User, counterparty: User, app,
) -> None:
    if app.direction == app_svc.DIRECTION_STUDENT:
        await notif.notify_application_received(
            db,
            company_user_id=counterparty.id,
            company_email=counterparty.email,
            company_name=counterparty.name,
            student_name=actor.name,
            app_id=app.id,
        )
    else:
        await notif.notify_company_invitation(
            db,
            student_id=counterparty.id,
            student_email=counterparty.email,
            student_name=counterparty.name,
            company_name=actor.name,
            app_id=app.id,
        )
