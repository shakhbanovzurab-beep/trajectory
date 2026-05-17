import logging
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel as PydanticBaseModel
from sqlalchemy import select, func, or_, update, delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models.user import User
from app.models.vacancy import Vacancy
from app.models.channel import Channel, ChannelAdmin, ChannelMessage, ChannelBan, BroadcastBlock
from app.parser.parser import parser_status, run_parser
from app.schemas.admin import (
    AdminDashboardResponse,
    AdminCreateVacancyRequest,
    AdminPendingVacancyItem,
    AdminPendingVacancyListResponse,
    AdminUserItem,
    AdminUserListResponse,
    AdminUserUpdateRequest,
    AdminVacancyItem,
    AdminVacancyListResponse,
    AdminVacancyUpdateRequest,
    BulkArchiveRequest,
    ModerateVacancyRequest,
    SystemSettingsResponse,
)
from app.services.auth_service import get_admin_user, is_smtp_configured
from app.services import token_tracking_service as _tok
from app.services.cache_service import cache_delete_pattern
from app.services.pricing_service import get_pricing, update_pricing
from app.services import timeweb_service
from app.models.company_profile import CompanyProfile

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin", tags=["admin"])


# ── Dashboard ──────────────────────────────────────────────


@router.get("/dashboard", response_model=AdminDashboardResponse)
async def admin_dashboard(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    now = datetime.utcnow()

    total_users = (await db.execute(select(func.count()).select_from(User).where(User.is_admin == False))).scalar() or 0

    new_users_week = (
        await db.execute(
            select(func.count())
            .select_from(User)
            .where(
                User.is_admin == False,
                User.created_at >= now - timedelta(days=7),
            )
        )
    ).scalar() or 0

    new_users_month = (
        await db.execute(
            select(func.count())
            .select_from(User)
            .where(
                User.is_admin == False,
                User.created_at >= now - timedelta(days=30),
            )
        )
    ).scalar() or 0

    active_users_7d = (
        await db.execute(
            select(func.count())
            .select_from(User)
            .where(
                User.is_admin == False,
                User.updated_at >= now - timedelta(days=7),
            )
        )
    ).scalar() or 0

    total_vacancies = (
        await db.execute(select(func.count()).select_from(Vacancy).where(Vacancy.archived == False))
    ).scalar() or 0

    archived_vacancies = (
        await db.execute(select(func.count()).select_from(Vacancy).where(Vacancy.archived == True))
    ).scalar() or 0

    # User growth last 30 days
    growth_q = await db.execute(
        select(
            func.date(User.created_at).label("date"),
            func.count().label("count"),
        )
        .where(User.is_admin == False, User.created_at >= now - timedelta(days=30))
        .group_by(func.date(User.created_at))
        .order_by(func.date(User.created_at))
    )
    user_growth = [{"date": str(r.date), "count": r.count} for r in growth_q.all()]

    return AdminDashboardResponse(
        total_users=total_users,
        new_users_week=new_users_week,
        new_users_month=new_users_month,
        active_users_7d=active_users_7d,
        total_vacancies=total_vacancies,
        archived_vacancies=archived_vacancies,
        parser_status=dict(parser_status),
        user_growth=user_growth,
    )


# ── Users ──────────────────────────────────────────────────


def _user_to_item(u: User) -> AdminUserItem:
    return AdminUserItem(
        id=u.id,
        email=u.email,
        name=u.name,
        username=u.username,
        is_verified=u.is_verified,
        is_blocked=u.is_blocked,
        is_admin=u.is_admin,
        is_employer=u.is_employer,
        location=u.location,
        job_title=u.job_title,
        resume_filename=u.resume_filename,
        onboarding=u.onboarding,
        created_at=u.created_at.isoformat() if u.created_at else None,
        updated_at=u.updated_at.isoformat() if u.updated_at else None,
    )


@router.get("/users", response_model=AdminUserListResponse)
async def list_users(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: str = Query(""),
    sort_by: str = Query("created_at"),
    order: str = Query("desc"),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    q = select(User).where(User.is_admin == False)
    count_q = select(func.count()).select_from(User).where(User.is_admin == False)

    if search:
        from app.utils.sql import escape_like
        s = escape_like(search)
        flt = or_(User.name.ilike(f"%{s}%"), User.email.ilike(f"%{s}%"))
        q = q.where(flt)
        count_q = count_q.where(flt)

    total = (await db.execute(count_q)).scalar() or 0

    _ALLOWED_SORT = {"created_at", "name", "email", "updated_at"}
    sort_col = getattr(User, sort_by if sort_by in _ALLOWED_SORT else "created_at")
    q = q.order_by(sort_col.desc() if order == "desc" else sort_col.asc())
    q = q.offset((page - 1) * limit).limit(limit)

    result = await db.execute(q)
    users = [_user_to_item(u) for u in result.scalars().all()]

    return AdminUserListResponse(data=users, total=total)


@router.get("/users/{user_id}")
async def get_user(
    user_id: str,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(404, "User not found")
    item = _user_to_item(user)
    return item.model_dump()


@router.put("/users/{user_id}")
async def update_user(
    user_id: str,
    req: AdminUserUpdateRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(404, "User not found")
    if user.is_admin:
        raise HTTPException(400, "Cannot modify admin user")

    if req.is_blocked is not None:
        user.is_blocked = req.is_blocked
    if req.is_verified is not None:
        user.is_verified = req.is_verified
    if req.name is not None:
        user.name = req.name
    if req.is_employer is not None:
        if user.is_employer and not req.is_employer:
            await _cleanup_employer_storage(user_id, db)
        user.is_employer = req.is_employer
    await db.commit()
    await db.refresh(user)
    return _user_to_item(user).model_dump()


@router.delete("/users/{user_id}")
async def delete_user(
    user_id: str,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    if user_id == admin.id:
        raise HTTPException(400, "Cannot delete yourself")
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(404, "User not found")
    if user.is_admin:
        raise HTTPException(400, "Cannot delete admin user")

    if user.is_employer:
        await _cleanup_employer_storage(user_id, db)

    await db.delete(user)
    await db.commit()
    return {"message": "User deleted"}


async def _cleanup_employer_storage(user_id: str, db: AsyncSession) -> None:
    """Deprovision Timeweb S3 bucket and subdomain for a deleted employer."""
    import threading
    result = await db.execute(
        select(CompanyProfile).where(CompanyProfile.user_id == user_id)
    )
    profile = result.scalar_one_or_none()
    if not profile or not profile.tw_bucket_id or not profile.company_slug:
        return
    threading.Thread(
        target=timeweb_service.deprovision_company_storage,
        args=(profile.tw_bucket_id, profile.company_slug),
        daemon=True,
    ).start()


# ── Vacancies ──────────────────────────────────────────────


def _vacancy_to_item(v: Vacancy) -> AdminVacancyItem:
    return AdminVacancyItem(
        id=v.id,
        title=v.title,
        company=v.company,
        salary_from=v.salary_from,
        salary_to=v.salary_to,
        experience=v.experience,
        area=v.area,
        direction=v.direction,
        published_at=v.published_at.isoformat() if v.published_at else None,
        url=v.url,
        archived=v.archived,
        key_skills=v.key_skills or [],
        source=v.source,
        hr_contact_url=v.hr_contact_url,
        moderation_status=v.moderation_status,
        expires_at=v.expires_at.isoformat() if v.expires_at else None,
    )


# ── Moderation (Telegram-ingested vacancies) ───────────────


def _pending_item(
    v: Vacancy, raw_text: str | None, forward_from: str | None,
) -> AdminPendingVacancyItem:
    base = _vacancy_to_item(v).model_dump()
    return AdminPendingVacancyItem(
        **base, raw_text=raw_text, forward_from=forward_from,
    )


@router.get("/vacancies/pending", response_model=AdminPendingVacancyListResponse)
async def list_pending_vacancies(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    from app.models.telegram_ingest import TelegramIngest

    count_q = select(func.count()).select_from(Vacancy).where(
        Vacancy.moderation_status == "pending"
    )
    total = (await db.execute(count_q)).scalar() or 0

    rows = await db.execute(
        select(Vacancy, TelegramIngest.raw_text, TelegramIngest.forward_from)
        .outerjoin(TelegramIngest, TelegramIngest.vacancy_id == Vacancy.id)
        .where(Vacancy.moderation_status == "pending")
        .order_by(Vacancy.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    )
    data = [_pending_item(v, raw, fwd) for v, raw, fwd in rows.all()]
    return AdminPendingVacancyListResponse(data=data, total=total)


@router.post("/vacancies/{vacancy_id}/moderate")
async def moderate_vacancy(
    vacancy_id: str,
    req: ModerateVacancyRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    if req.action not in ("approve", "reject"):
        raise HTTPException(400, "action must be 'approve' or 'reject'")

    result = await db.execute(select(Vacancy).where(Vacancy.id == vacancy_id))
    vacancy = result.scalar_one_or_none()
    if not vacancy:
        raise HTTPException(404, "Vacancy not found")

    if req.action == "approve":
        vacancy.moderation_status = "approved"
        vacancy.archived = False
    else:
        vacancy.moderation_status = "rejected"
        vacancy.archived = True
    await db.commit()
    await cache_delete_pattern("vacancy:list:*")
    await cache_delete_pattern("vacancy:filters")
    return {"id": vacancy.id, "moderation_status": vacancy.moderation_status}


@router.get("/vacancies", response_model=AdminVacancyListResponse)
async def list_vacancies(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    search: str = Query(""),
    direction: Optional[str] = Query(None),
    archived: Optional[bool] = Query(None),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    q = select(Vacancy)
    count_q = select(func.count()).select_from(Vacancy)

    filters = []
    if archived is not None:
        filters.append(Vacancy.archived == archived)
    if direction:
        filters.append(Vacancy.direction == direction)
    if search:
        from app.utils.sql import escape_like
        sv = escape_like(search)
        filters.append(
            or_(
                Vacancy.title.ilike(f"%{sv}%"),
                Vacancy.company.ilike(f"%{sv}%"),
            )
        )

    for f in filters:
        q = q.where(f)
        count_q = count_q.where(f)

    total = (await db.execute(count_q)).scalar() or 0
    q = q.order_by(Vacancy.published_at.desc()).offset((page - 1) * limit).limit(limit)

    result = await db.execute(q)
    vacancies = [_vacancy_to_item(v) for v in result.scalars().all()]

    return AdminVacancyListResponse(data=vacancies, total=total)


@router.get("/vacancies/{vacancy_id}")
async def get_vacancy(
    vacancy_id: str,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Vacancy).where(Vacancy.id == vacancy_id))
    v = result.scalar_one_or_none()
    if not v:
        raise HTTPException(404, "Vacancy not found")
    return _vacancy_to_item(v).model_dump()


@router.put("/vacancies/{vacancy_id}")
async def update_vacancy(
    vacancy_id: str,
    req: AdminVacancyUpdateRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Vacancy).where(Vacancy.id == vacancy_id))
    v = result.scalar_one_or_none()
    if not v:
        raise HTTPException(404, "Vacancy not found")
    if req.title is not None:
        v.title = req.title
    if req.company is not None:
        v.company = req.company
    if req.direction is not None:
        v.direction = req.direction
    if req.archived is not None:
        v.archived = req.archived
    if req.hr_contact_url is not None:
        v.hr_contact_url = req.hr_contact_url
    await db.commit()
    await db.refresh(v)
    return _vacancy_to_item(v).model_dump()


@router.post("/vacancies/create")
async def create_manual_vacancy(
    req: AdminCreateVacancyRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a manual vacancy (e.g. from Telegram HR post)."""
    import uuid
    from app.services.direction_classifier import classify_direction

    direction = classify_direction(
        req.title,
        req.description or "",
        req.key_skills or [],
        req.direction,
    )

    vacancy = Vacancy(
        id=f"manual-{uuid.uuid4().hex[:12]}",
        title=req.title,
        company=req.company,
        description=req.description or None,
        salary_from=req.salary_from,
        salary_to=req.salary_to,
        experience=req.experience,
        area=req.area,
        direction=direction,
        key_skills=req.key_skills,
        hr_contact_url=req.hr_contact_url or None,
        source="manual",
        url=req.hr_contact_url or "",
        published_at=datetime.utcnow(),
        created_by=admin.id,
    )
    from app.services.embedding_service import embed_vacancy
    vacancy.embedding = embed_vacancy(vacancy)

    db.add(vacancy)
    await db.commit()
    await db.refresh(vacancy)
    return _vacancy_to_item(vacancy).model_dump()


@router.post("/backfill-embeddings")
async def backfill_embeddings(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Backfill embeddings for vacancies and users that don't have one yet."""
    from app.services.embedding_service import (
        backfill_vacancy_embeddings, backfill_user_embeddings,
    )
    vac_count = await backfill_vacancy_embeddings(db)
    user_count = await backfill_user_embeddings(db)
    return {"vacancies_backfilled": vac_count, "users_backfilled": user_count}


@router.post("/vacancies/bulk-archive")
async def bulk_archive(
    req: BulkArchiveRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    await db.execute(update(Vacancy).where(Vacancy.id.in_(req.vacancy_ids)).values(archived=req.archive))
    await db.commit()
    return {"message": f"{'Archived' if req.archive else 'Unarchived'} {len(req.vacancy_ids)} vacancies"}


# ── Parser ─────────────────────────────────────────────────


@router.get("/parser/status")
async def get_parser_status(admin: User = Depends(get_admin_user)):
    return dict(parser_status)


@router.post("/parser/run")
async def trigger_parser(admin: User = Depends(get_admin_user)):
    if parser_status["status"] == "running":
        return {"status": "already_running"}
    import asyncio

    asyncio.create_task(run_parser())
    return {"status": "started"}


# ── Settings ───────────────────────────────────────────────


@router.get("/settings", response_model=SystemSettingsResponse)
async def get_settings(admin: User = Depends(get_admin_user)):
    db_host = ""
    try:
        from urllib.parse import urlparse

        parsed = urlparse(settings.database_url.replace("+asyncpg", ""))
        db_host = parsed.hostname or "unknown"
    except Exception:
        db_host = "unknown"

    return SystemSettingsResponse(
        smtp_configured=is_smtp_configured(),
        smtp_host=settings.smtp_host,
        smtp_port=settings.smtp_port,
        deepseek_configured=bool(settings.deepseek_api_key),
        hh_token_configured=bool(settings.hh_token),
        parse_interval_hours=settings.parse_interval_hours,
        database_host=db_host,
    )


@router.post("/cache/clear")
async def clear_cache(admin: User = Depends(get_admin_user)):
    await cache_delete_pattern("stats:*")
    await cache_delete_pattern("analytics:*")
    await cache_delete_pattern("skill_graph*")
    await cache_delete_pattern("vacancy:*")
    await cache_delete_pattern("chat:*")
    return {"message": "All caches cleared"}


# ── Pricing Management ────────────────────────────────────


@router.get("/pricing")
async def admin_get_pricing(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    return await get_pricing(db)


class PricingUpdateRequest(PydanticBaseModel):
    b2c_pro_price: int | None = None
    b2c_pro_days: int | None = None
    b2c_annual_price: int | None = None
    b2c_annual_days: int | None = None
    b2b_starter_price: int | None = None
    b2b_growth_price: int | None = None
    b2b_enterprise_price: int | None = None


@router.put("/pricing")
async def admin_update_pricing(
    req: PricingUpdateRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    updates = {k: v for k, v in req.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")
    return await update_pricing(db, updates)


# ── Channel Moderation ────────────────────────────────────


class BanRequest(PydanticBaseModel):
    reason: str | None = None


@router.get("/channels")
async def admin_list_channels(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """List all channels with member counts and ban counts."""
    channels = (await db.execute(select(Channel).order_by(Channel.sort_order))).scalars().all()

    result = []
    for ch in channels:
        member_count = (
            await db.execute(
                select(func.count(func.distinct(ChannelMessage.sender_id))).where(ChannelMessage.channel_id == ch.id)
            )
        ).scalar() or 0

        ban_count = (
            await db.execute(select(func.count()).select_from(ChannelBan).where(ChannelBan.channel_id == ch.id))
        ).scalar() or 0

        result.append(
            {
                "id": ch.id,
                "slug": ch.slug,
                "name": ch.name,
                "admin_only": ch.admin_only,
                "member_count": member_count,
                "ban_count": ban_count,
            }
        )
    return result


@router.get("/channels/{channel_id}/members")
async def admin_channel_members(
    channel_id: int,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """List all unique users who posted in a channel, with ban status."""
    # Get distinct senders
    sender_ids = (
        (
            await db.execute(
                select(func.distinct(ChannelMessage.sender_id)).where(ChannelMessage.channel_id == channel_id)
            )
        )
        .scalars()
        .all()
    )

    if not sender_ids:
        return []

    # Get user info
    users = (await db.execute(select(User).where(User.id.in_(sender_ids)))).scalars().all()

    # Get bans for this channel
    bans = (await db.execute(select(ChannelBan).where(ChannelBan.channel_id == channel_id))).scalars().all()
    banned_map = {b.user_id: {"reason": b.reason, "banned_at": str(b.created_at)} for b in bans}

    # Message counts per user
    msg_counts = dict(
        (
            await db.execute(
                select(ChannelMessage.sender_id, func.count())
                .where(ChannelMessage.channel_id == channel_id)
                .group_by(ChannelMessage.sender_id)
            )
        ).all()
    )

    result = []
    for u in users:
        ban_info = banned_map.get(u.id)
        result.append(
            {
                "id": u.id,
                "name": u.name,
                "email": u.email,
                "avatar_url": u.avatar_url,
                "message_count": msg_counts.get(u.id, 0),
                "is_banned": u.id in banned_map,
                "ban_reason": ban_info["reason"] if ban_info else None,
                "banned_at": ban_info["banned_at"] if ban_info else None,
                "is_blocked": u.is_blocked,
            }
        )
    result.sort(key=lambda x: (-int(x["is_banned"]), -x["message_count"]))
    return result


@router.post("/channels/{channel_id}/ban/{user_id}")
async def admin_ban_user_from_channel(
    channel_id: int,
    user_id: str,
    req: BanRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Ban a user from a specific channel."""
    # Check channel exists
    ch = (await db.execute(select(Channel).where(Channel.id == channel_id))).scalar_one_or_none()
    if not ch:
        raise HTTPException(status_code=404, detail="Channel not found")

    # Check user exists
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Check if already banned
    existing = (
        await db.execute(select(ChannelBan).where(ChannelBan.channel_id == channel_id, ChannelBan.user_id == user_id))
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=400, detail="User is already banned from this channel")

    ban = ChannelBan(
        channel_id=channel_id,
        user_id=user_id,
        reason=req.reason,
        banned_by=admin.id,
    )
    db.add(ban)
    await db.commit()
    return {"message": f"User {user.name} banned from {ch.name}"}


@router.delete("/channels/{channel_id}/ban/{user_id}")
async def admin_unban_user_from_channel(
    channel_id: int,
    user_id: str,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Unban a user from a specific channel."""
    result = await db.execute(
        select(ChannelBan).where(ChannelBan.channel_id == channel_id, ChannelBan.user_id == user_id)
    )
    ban = result.scalar_one_or_none()
    if not ban:
        raise HTTPException(status_code=404, detail="Ban not found")

    await db.delete(ban)
    await db.commit()
    return {"message": "User unbanned"}


@router.get("/channels/{channel_id}/bans")
async def admin_channel_bans(
    channel_id: int,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """List all bans for a channel."""
    bans = (await db.execute(select(ChannelBan).where(ChannelBan.channel_id == channel_id))).scalars().all()

    result = []
    for b in bans:
        user = (await db.execute(select(User).where(User.id == b.user_id))).scalar_one_or_none()
        result.append(
            {
                "id": b.id,
                "user_id": b.user_id,
                "user_name": user.name if user else "Deleted",
                "user_email": user.email if user else "",
                "reason": b.reason,
                "banned_at": str(b.created_at),
            }
        )
    return result


# ── Admin channel broadcast ───────────────────────────────

TRAJECTORY_BOT_USER_ID = "trajectory-official"


class AdminSendMessageRequest(PydanticBaseModel):
    text: str


async def _ensure_trajectory_user(db: AsyncSession) -> User:
    """Return (creating if needed) the x-trajectory.ru system bot user."""
    existing = (
        await db.execute(select(User).where(User.id == TRAJECTORY_BOT_USER_ID))
    ).scalar_one_or_none()
    if existing:
        return existing
    bot = User(
        id=TRAJECTORY_BOT_USER_ID,
        email="bot@x-trajectory.ru",
        name="Траектория",
        is_verified=True,
        is_admin=False,
    )
    db.add(bot)
    await db.commit()
    await db.refresh(bot)
    return bot


@router.post("/channels/{channel_id}/send")
async def admin_send_channel_message(
    channel_id: int,
    req: AdminSendMessageRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Send a message to a channel on behalf of x-trajectory.ru."""
    if not req.text or not req.text.strip():
        raise HTTPException(status_code=400, detail="Empty message")

    ch = (await db.execute(select(Channel).where(Channel.id == channel_id))).scalar_one_or_none()
    if not ch:
        raise HTTPException(status_code=404, detail="Channel not found")

    bot = await _ensure_trajectory_user(db)

    msg = ChannelMessage(
        channel_id=channel_id,
        sender_id=bot.id,
        text=req.text.strip(),
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)

    from app.api.channels import _build_single_message
    from app.api.ws import broadcast_channel_message

    resp = await _build_single_message(msg, bot, admin.id, db)
    await broadcast_channel_message(ch.slug, resp, bot.id)

    return resp



@router.get("/token-usage")
async def get_token_usage(
    days: int = Query(30, ge=1, le=365),
    admin: User = Depends(get_admin_user),
):
    """Daily token consumption and cost by model group."""
    daily = await _tok.daily_stats(days)
    all_totals = await _tok.totals()
    return {"daily": daily, "totals": all_totals}


@router.post("/channels/{channel_id}/broadcast-block")
async def block_broadcast(
    channel_id: int,
    reason: str = Query("", description="Block reason"),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Block broadcasts for a channel."""
    existing = await db.execute(
        select(BroadcastBlock).where(BroadcastBlock.channel_id == channel_id)
    )
    if existing.scalar_one_or_none():
        return {"ok": True, "message": "Already blocked"}
    db.add(BroadcastBlock(channel_id=channel_id, blocked_by=admin.id, reason=reason or None))
    await db.commit()
    return {"ok": True, "message": "Broadcast blocked"}


@router.delete("/channels/{channel_id}/broadcast-block")
async def unblock_broadcast(
    channel_id: int,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Unblock broadcasts for a channel."""
    await db.execute(delete(BroadcastBlock).where(BroadcastBlock.channel_id == channel_id))
    await db.commit()
    return {"ok": True, "message": "Broadcast unblocked"}


# ── Channel admin management ──


@router.get("/channels/{channel_id}/admins")
async def list_channel_admins(
    channel_id: int,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """List users who are admins for a specific channel."""
    rows = await db.execute(
        select(ChannelAdmin, User)
        .join(User, User.id == ChannelAdmin.user_id)
        .where(ChannelAdmin.channel_id == channel_id)
        .order_by(ChannelAdmin.created_at)
    )
    return [
        {
            "user_id": ca.user_id,
            "name": u.name,
            "avatar_url": u.avatar_url,
            "granted_at": ca.created_at.isoformat() if ca.created_at else None,
        }
        for ca, u in rows.all()
    ]


@router.post("/channels/{channel_id}/admins/{user_id}")
async def assign_channel_admin(
    channel_id: int,
    user_id: str,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Assign a user as channel admin."""
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    existing = await db.execute(
        select(ChannelAdmin).where(
            ChannelAdmin.channel_id == channel_id,
            ChannelAdmin.user_id == user_id,
        )
    )
    if existing.scalar_one_or_none():
        return {"ok": True, "message": "Already a channel admin"}
    db.add(ChannelAdmin(
        channel_id=channel_id, user_id=user_id, granted_by=admin.id,
    ))
    await db.commit()
    return {"ok": True, "message": f"{user.name} is now channel admin"}


@router.delete("/channels/{channel_id}/admins/{user_id}")
async def remove_channel_admin(
    channel_id: int,
    user_id: str,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove channel admin role from a user."""
    result = await db.execute(
        delete(ChannelAdmin).where(
            ChannelAdmin.channel_id == channel_id,
            ChannelAdmin.user_id == user_id,
        )
    )
    await db.commit()
    if result.rowcount == 0:
        raise HTTPException(404, "User is not a channel admin")
    return {"ok": True, "message": "Channel admin removed"}
