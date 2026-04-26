"""Глобальный поиск: вакансии, навыки, люди, каналы, сообщения.

Tenant-scoping встроен: студент видит только то, что доступно ему как
пользователю своего вуза (плюс cross-university и public). Текстовое
сравнение — case-insensitive по `func.lower(...).contains(...)`. Без
полнотекстовых индексов: для MVP объёмов хватает.
"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.channel import Channel
from app.models.channel_message import ChannelMessage
from app.models.direct_message import DirectMessage
from app.models.direct_thread import DirectThread
from app.models.employer_profile import EmployerProfile
from app.models.user import User, UserRole
from app.models.vacancy import Vacancy, VacancyStatus, VacancyVisibility
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/search", tags=["search"])


def _vacancy_visibility_clause(user: User):
    clauses = [
        Vacancy.visibility == VacancyVisibility.public,
        Vacancy.visibility == VacancyVisibility.cross_university,
    ]
    if user.university_id is not None:
        clauses.append(
            and_(
                Vacancy.visibility == VacancyVisibility.own_university,
                Vacancy.university_id == user.university_id,
            )
        )
    return or_(*clauses)


def _channel_visibility_clause(user: User):
    if user.university_id is not None:
        return or_(
            Channel.university_id == user.university_id,
            Channel.university_id.is_(None),
        )
    return Channel.university_id.is_(None)


async def _search_vacancies(
    session: AsyncSession, query: str, user: User
) -> list[dict]:
    base_query = (
        select(
            Vacancy.id,
            Vacancy.title,
            Vacancy.employer_id,
            Vacancy.format,
            Vacancy.paid,
            Vacancy.payment_terms,
        )
        .where(Vacancy.status == VacancyStatus.published)
        .where(func.lower(Vacancy.title).contains(query))
    )
    if user.role == UserRole.employer:
        base_query = base_query.where(Vacancy.employer_id == user.id)
    elif user.role == UserRole.student:
        base_query = base_query.where(_vacancy_visibility_clause(user))
    rows = (
        await session.execute(
            base_query.order_by(Vacancy.published_at.desc().nullslast()).limit(5)
        )
    ).all()
    employer_ids = {r.employer_id for r in rows}
    names = await _employer_names(session, employer_ids)
    return [
        {
            "id": r.id,
            "title": r.title,
            "company": names.get(r.employer_id, ""),
            "format": r.format.value if r.format else None,
            "paid": r.paid,
            "payment_terms": r.payment_terms,
        }
        for r in rows
    ]


async def _employer_names(
    session: AsyncSession, employer_ids: set[int]
) -> dict[int, str]:
    if not employer_ids:
        return {}
    rows = await session.execute(
        select(EmployerProfile.user_id, EmployerProfile.company_name).where(
            EmployerProfile.user_id.in_(employer_ids)
        )
    )
    return {row[0]: row[1] for row in rows}


_SKILLS_BASE = """
    SELECT skill, COUNT(*) AS cnt
    FROM vacancies AS v,
         json_array_elements_text(v.required_skills) AS skill
    WHERE v.status = 'published' AND LOWER(skill) LIKE :like
"""

_SKILLS_TAIL = " GROUP BY skill ORDER BY cnt DESC LIMIT 6"

_SKILLS_EMPLOYER = text(_SKILLS_BASE + " AND v.employer_id = :uid" + _SKILLS_TAIL)
_SKILLS_STUDENT_TENANT = text(
    _SKILLS_BASE
    + " AND (v.visibility IN ('public','cross_university')"
    + " OR (v.visibility = 'own_university' AND v.university_id = :uni))"
    + _SKILLS_TAIL
)
_SKILLS_STUDENT_PUBLIC = text(
    _SKILLS_BASE
    + " AND v.visibility IN ('public','cross_university')"
    + _SKILLS_TAIL
)
_SKILLS_ALL = text(_SKILLS_BASE + _SKILLS_TAIL)


def _skills_query(user: User, like: str):
    if user.role == UserRole.employer:
        return _SKILLS_EMPLOYER, {"like": like, "uid": user.id}
    if user.role == UserRole.student and user.university_id is not None:
        return _SKILLS_STUDENT_TENANT, {"like": like, "uni": user.university_id}
    if user.role == UserRole.student:
        return _SKILLS_STUDENT_PUBLIC, {"like": like}
    return _SKILLS_ALL, {"like": like}


async def _search_skills(
    session: AsyncSession, like: str, user: User
) -> list[dict]:
    sql, params = _skills_query(user, like)
    rows = await session.execute(sql, params)
    return [{"name": name, "count": cnt} for name, cnt in rows.fetchall()]


async def _search_people(
    session: AsyncSession, query: str, user: User
) -> list[dict]:
    bare = query.lstrip("@")
    base = (
        select(User.id, User.full_name, User.username, User.avatar_url, User.role)
        .where(User.id != user.id, User.is_active.is_(True))
        .where(
            or_(
                func.lower(User.full_name).contains(query),
                func.lower(User.username).contains(bare),
            )
        )
    )
    if user.university_id is not None:
        base = base.where(
            or_(
                User.university_id == user.university_id,
                User.university_id.is_(None),
            )
        )
    rows = (await session.execute(base.order_by(User.full_name).limit(5))).all()
    return [
        {
            "id": r.id,
            "name": r.full_name,
            "username": r.username,
            "avatar_url": r.avatar_url,
            "role": r.role.value if r.role else None,
        }
        for r in rows
    ]


async def _search_channels(
    session: AsyncSession, query: str, user: User
) -> list[dict]:
    rows = await session.execute(
        select(Channel.id, Channel.slug, Channel.name, Channel.description)
        .where(_channel_visibility_clause(user))
        .where(
            or_(
                func.lower(Channel.name).contains(query),
                func.lower(Channel.slug).contains(query),
                func.lower(Channel.description).contains(query),
            )
        )
        .order_by(Channel.sort_order)
        .limit(5)
    )
    return [
        {"slug": r.slug, "name": r.name, "description": r.description}
        for r in rows.fetchall()
    ]


def _truncate(body: str, limit: int = 120) -> str:
    return body[:limit] + ("…" if len(body) > limit else "")


async def _search_channel_messages(
    session: AsyncSession, query: str, user: User
) -> list[dict]:
    rows = await session.execute(
        select(
            ChannelMessage.id,
            ChannelMessage.body,
            ChannelMessage.created_at,
            Channel.slug,
            Channel.name,
            User.full_name.label("sender_name"),
        )
        .join(Channel, Channel.id == ChannelMessage.channel_id)
        .join(User, User.id == ChannelMessage.sender_id)
        .where(
            ChannelMessage.deleted_at.is_(None),
            func.lower(ChannelMessage.body).contains(query),
            _channel_visibility_clause(user),
        )
        .order_by(ChannelMessage.created_at.desc())
        .limit(3)
    )
    return [
        {
            "type": "channel",
            "message_id": r.id,
            "channel_slug": r.slug,
            "channel_name": r.name,
            "sender_name": r.sender_name,
            "text": _truncate(r.body),
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows.fetchall()
    ]


async def _search_dm_messages(
    session: AsyncSession, query: str, user: User
) -> list[dict]:
    rows = await session.execute(
        select(
            DirectMessage.id,
            DirectMessage.body,
            DirectMessage.created_at,
            DirectMessage.thread_id,
            DirectThread.user_a_id,
            DirectThread.user_b_id,
            User.full_name.label("sender_name"),
        )
        .join(DirectThread, DirectThread.id == DirectMessage.thread_id)
        .join(User, User.id == DirectMessage.sender_id)
        .where(
            DirectMessage.deleted_at.is_(None),
            func.lower(DirectMessage.body).contains(query),
            or_(
                DirectThread.user_a_id == user.id,
                DirectThread.user_b_id == user.id,
            ),
        )
        .order_by(DirectMessage.created_at.desc())
        .limit(3)
    )
    results = []
    for r in rows.fetchall():
        peer_id = r.user_b_id if r.user_a_id == user.id else r.user_a_id
        results.append(
            {
                "type": "dm",
                "message_id": r.id,
                "thread_id": r.thread_id,
                "peer_id": peer_id,
                "sender_name": r.sender_name,
                "text": _truncate(r.body),
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
        )
    return results


async def _merged_messages(
    session: AsyncSession, query: str, user: User
) -> list[dict]:
    channel = await _search_channel_messages(session, query, user)
    dm = await _search_dm_messages(session, query, user)
    merged = channel + dm
    merged.sort(key=lambda m: m.get("created_at") or "", reverse=True)
    return merged[:5]


@router.get("")
async def global_search(
    q: str = Query(..., min_length=1, max_length=200),
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
) -> dict:
    """Поиск по вакансиям, навыкам, людям, каналам и сообщениям."""
    query = q.strip().lower()
    like = f"%{query}%"
    return {
        "vacancies": await _search_vacancies(session, query, user),
        "skills": await _search_skills(session, like, user),
        "people": await _search_people(session, query, user),
        "channels": await _search_channels(session, query, user),
        "messages": await _merged_messages(session, query, user),
    }
