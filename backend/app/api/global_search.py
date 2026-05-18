"""Global search across vacancies, users, channels, and messages."""

import logging

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, or_, func, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.vacancy import Vacancy
from app.models.channel import Channel, ChannelMessage
from app.models.side_job_dispute import SideJobConversation
from app.models.direct_message import DirectConversation, DirectMessage
from app.models.shop import ShopProduct
from app.services.auth_service import get_current_user

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/search", tags=["search"])


def _format_salary(row) -> str | None:
    if not row.salary_from and not row.salary_to:
        return None
    parts = []
    if row.salary_from:
        parts.append(f"от {row.salary_from:,}".replace(",", " "))
    if row.salary_to:
        parts.append(f"до {row.salary_to:,}".replace(",", " "))
    return " ".join(parts) + " ₽"


async def _search_vacancies(db: AsyncSession, query: str) -> list[dict]:
    vac_r = await db.execute(
        select(Vacancy.id, Vacancy.title, Vacancy.company, Vacancy.salary_from, Vacancy.salary_to, Vacancy.area)
        .where(
            Vacancy.archived == False,
            or_(func.lower(Vacancy.title).contains(query), func.lower(Vacancy.company).contains(query)),
        )
        .order_by(Vacancy.published_at.desc())
        .limit(5)
    )
    return [
        {"id": row.id, "title": row.title, "company": row.company, "salary": _format_salary(row), "area": row.area}
        for row in vac_r.fetchall()
    ]


async def _search_skills(db: AsyncSession, like: str) -> list[dict]:
    skill_r = await db.execute(
        text("""
        SELECT skill, COUNT(*) as cnt
        FROM vacancies, json_array_elements_text(key_skills) AS skill
        WHERE archived = false AND LOWER(skill) LIKE :like
        GROUP BY skill ORDER BY cnt DESC LIMIT 6
    """),
        {"like": like},
    )
    return [{"name": name, "count": cnt} for name, cnt in skill_r.fetchall()]


async def _search_people(db: AsyncSession, query: str, user_id: str) -> list[dict]:
    bare = query.lstrip("@")
    people_r = await db.execute(
        select(User.id, User.name, User.avatar_url, User.job_title, User.username)
        .where(
            User.id != user_id, User.is_blocked == False, User.is_verified == True,
            or_(
                func.lower(User.name).contains(query),
                func.lower(User.job_title).contains(query),
                func.lower(User.username).contains(bare),
            ),
        )
        .order_by(User.name)
        .limit(5)
    )
    return [
        {"id": r.id, "name": r.name, "avatar_url": r.avatar_url, "job_title": r.job_title, "username": r.username}
        for r in people_r.fetchall()
    ]


async def _search_channels(db: AsyncSession, query: str) -> list[dict]:
    ch_r = await db.execute(
        select(Channel.id, Channel.slug, Channel.name, Channel.description)
        .where(
            Channel.id.notin_(select(SideJobConversation.channel_id)),
            or_(
                func.lower(Channel.name).contains(query),
                func.lower(Channel.slug).contains(query),
                func.lower(Channel.description).contains(query),
            ),
        )
        .order_by(Channel.sort_order)
        .limit(5)
    )
    return [{"slug": r.slug, "name": r.name, "description": r.description} for r in ch_r.fetchall()]


async def _search_channel_messages(db: AsyncSession, query: str, user_id: str) -> list[dict]:
    from sqlalchemy import or_

    cm_r = await db.execute(
        select(ChannelMessage.id, ChannelMessage.text, ChannelMessage.created_at,
               Channel.slug, Channel.name, User.name.label("sender_name"))
        .join(Channel, Channel.id == ChannelMessage.channel_id)
        .join(User, User.id == ChannelMessage.sender_id)
        .where(
            ChannelMessage.text.isnot(None),
            func.lower(ChannelMessage.text).contains(query),
            or_(
                ChannelMessage.visible_only_to_user_id.is_(None),
                ChannelMessage.visible_only_to_user_id == user_id,
            ),
            Channel.id.notin_(select(SideJobConversation.channel_id)),
        )
        .order_by(ChannelMessage.created_at.desc())
        .limit(3)
    )
    return [
        {
            "type": "channel", "message_id": r.id, "channel_slug": r.slug,
            "channel_name": r.name, "sender_name": r.sender_name,
            "text": r.text[:120] + ("..." if len(r.text) > 120 else ""),
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in cm_r.fetchall()
    ]


async def _search_dm_messages(db: AsyncSession, query: str, user_id: str) -> list[dict]:
    dm_r = await db.execute(
        select(DirectMessage.id, DirectMessage.text, DirectMessage.created_at,
               DirectMessage.sender_id, DirectConversation.user1_id, DirectConversation.user2_id,
               User.name.label("sender_name"))
        .join(DirectConversation, DirectConversation.id == DirectMessage.conversation_id)
        .join(User, User.id == DirectMessage.sender_id)
        .where(
            DirectMessage.text.isnot(None), func.lower(DirectMessage.text).contains(query),
            or_(DirectConversation.user1_id == user_id, DirectConversation.user2_id == user_id),
        )
        .order_by(DirectMessage.created_at.desc())
        .limit(3)
    )
    results = []
    for r in dm_r.fetchall():
        other_id = r.user2_id if r.user1_id == user_id else r.user1_id
        results.append({
            "type": "dm", "message_id": r.id, "user_id": other_id,
            "sender_name": r.sender_name,
            "text": r.text[:120] + ("..." if len(r.text) > 120 else ""),
            "created_at": r.created_at.isoformat() if r.created_at else None,
        })
    return results


@router.get("")
async def global_search(
    q: str = Query(..., min_length=1, max_length=200),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Search across vacancies, skills, users, channels, and messages."""
    query = q.strip().lower()
    like = f"%{query}%"

    messages = await _search_channel_messages(db, query, user.id) + await _search_dm_messages(db, query, user.id)
    messages.sort(key=lambda m: m.get("created_at") or "", reverse=True)

    return {
        "vacancies": await _search_vacancies(db, query),
        "skills": await _search_skills(db, like),
        "people": await _search_people(db, query, user.id),
        "channels": await _search_channels(db, query),
        "messages": messages[:5],
        "shop_products": await _search_shop_products(db, query),
    }


async def _search_shop_products(db: AsyncSession, query: str) -> list[dict]:
    rows = await db.execute(
        select(ShopProduct.id, ShopProduct.title, ShopProduct.slug,
               ShopProduct.price, ShopProduct.avg_rating)
        .where(
            ShopProduct.is_active.is_(True),
            func.lower(ShopProduct.title).contains(query),
        )
        .order_by(ShopProduct.purchase_count.desc())
        .limit(5)
    )
    return [
        {"id": r.id, "title": r.title, "slug": r.slug,
         "price": r.price, "avg_rating": float(r.avg_rating or 0)}
        for r in rows.fetchall()
    ]
