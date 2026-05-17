import hashlib
import logging
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.vacancy import Vacancy
from app.utils.sql import escape_like
from app.models.user import User
from app.models.interview_invitation import InterviewInvitation
from app.models.company_profile import CompanyProfile
from app.services.auth_service import get_current_user

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/notifications", tags=["notifications"])


def _make_id(*parts: str) -> str:
    return hashlib.md5("|".join(parts).encode(), usedforsecurity=False).hexdigest()[:12]


def _simple_skill_match(resume_text: str, vacancy) -> int:
    """Quick keyword match score 0-100."""
    if not vacancy.key_skills:
        return 0
    resume_lower = resume_text.lower()
    matched = sum(1 for s in vacancy.key_skills if s.lower() in resume_lower)
    return min(int(matched / max(len(vacancy.key_skills), 1) * 100), 100)


def _format_salary(vacancy) -> str:
    if not vacancy.salary_from and not vacancy.salary_to:
        return ""
    parts = []
    if vacancy.salary_from:
        parts.append(f"от {vacancy.salary_from:,}")
    if vacancy.salary_to:
        parts.append(f"до {vacancy.salary_to:,}")
    return f" | {' '.join(parts)} ₽"


def _vacancy_to_rec_notification(vacancy, score: int, today_str: str, now: datetime) -> dict:
    return {
        "id": _make_id("rec", vacancy.id, today_str),
        "type": "recommendation",
        "title": f"Рекомендация: {vacancy.title}",
        "description": f"{vacancy.company}, {vacancy.area}{_format_salary(vacancy)} — совпадение {score}%",
        "time": now.isoformat(),
        "url": vacancy.url,
    }


async def _new_vacancies_notification(db: AsyncSession, user: User, week_ago: datetime, now: datetime) -> dict | None:
    new_count_q = await db.execute(
        select(func.count()).where(Vacancy.archived == False, Vacancy.published_at >= week_ago)
    )
    new_count = new_count_q.scalar() or 0
    if new_count <= 0:
        return None
    direction_label = ""
    if user.onboarding and user.onboarding.get("desired_direction"):
        direction_label = " по вашему направлению"
    return {
        "id": _make_id("new_vacancies", str(now.isocalendar()[1])),
        "type": "vacancies",
        "title": "Новые вакансии",
        "description": f"{new_count} новых вакансий{direction_label} за последнюю неделю",
        "time": week_ago.isoformat(),
    }


async def _salary_trend_notification(db: AsyncSession, week_ago: datetime, two_weeks_ago: datetime, now: datetime) -> dict | None:
    this_week_q = await db.execute(
        select(func.avg((Vacancy.salary_from + Vacancy.salary_to) / 2)).where(
            Vacancy.archived == False, Vacancy.salary_from.isnot(None),
            Vacancy.salary_to.isnot(None), Vacancy.published_at >= week_ago,
        )
    )
    prev_week_q = await db.execute(
        select(func.avg((Vacancy.salary_from + Vacancy.salary_to) / 2)).where(
            Vacancy.archived == False, Vacancy.salary_from.isnot(None),
            Vacancy.salary_to.isnot(None), Vacancy.published_at >= two_weeks_ago,
            Vacancy.published_at < week_ago,
        )
    )
    this_week_salary = this_week_q.scalar()
    prev_week_salary = prev_week_q.scalar()
    if not this_week_salary or not prev_week_salary or prev_week_salary <= 0:
        return None
    change_pct = ((this_week_salary - prev_week_salary) / prev_week_salary) * 100
    if abs(change_pct) < 2:
        return None
    direction = "выросла" if change_pct > 0 else "снизилась"
    return {
        "id": _make_id("salary_trend", str(now.isocalendar()[1])),
        "type": "salary",
        "title": "Изменение зарплат",
        "description": f"Средняя зарплата {direction} на {abs(change_pct):.0f}% за неделю",
        "time": week_ago.isoformat(),
    }


async def _trending_skill_notification(db: AsyncSession, week_ago: datetime, now: datetime) -> dict | None:
    skills_q = await db.execute(
        select(Vacancy.key_skills).where(Vacancy.archived == False, Vacancy.published_at >= week_ago).limit(500)
    )
    skill_counts: dict[str, int] = {}
    for row in skills_q.scalars().all():
        if row:
            for s in row:
                skill_counts[s] = skill_counts.get(s, 0) + 1
    if not skill_counts:
        return None
    top_skill = max(skill_counts, key=skill_counts.get)
    return {
        "id": _make_id("trending_skill", str(now.isocalendar()[1])),
        "type": "skill",
        "title": "Навык в тренде",
        "description": f"{top_skill} — упоминается в {skill_counts[top_skill]} вакансиях на этой неделе",
        "time": week_ago.isoformat(),
    }


async def _direction_notification(db: AsyncSession, user: User, week_ago: datetime, now: datetime) -> dict | None:
    if not user.onboarding or not user.onboarding.get("desired_direction"):
        return None
    desired = user.onboarding["desired_direction"]
    dir_count_q = await db.execute(
        select(func.count()).where(
            Vacancy.archived == False, Vacancy.published_at >= week_ago,
            Vacancy.direction.ilike(f"%{escape_like(desired)}%"),
        )
    )
    dir_count = dir_count_q.scalar() or 0
    if dir_count <= 0:
        return None
    return {
        "id": _make_id("direction", desired, str(now.isocalendar()[1])),
        "type": "direction",
        "title": f"Вакансии: {desired}",
        "description": f"{dir_count} новых вакансий в вашем направлении за неделю",
        "time": week_ago.isoformat(),
    }


def _milestone_notification(total: int, now: datetime) -> dict | None:
    for m in [1000, 2000, 3000, 5000, 10000]:
        if m <= total < m + 500:
            return {
                "id": _make_id("milestone", str(m)),
                "type": "milestone",
                "title": "База вакансий растёт",
                "description": f"Уже {total:,} вакансий в базе «Траектории»",
                "time": now.isoformat(),
            }
    return None


async def _score_candidates(db: AsyncSession, resume_text: str, already_recommended: set, slots: int) -> list:
    candidates_q = await db.execute(
        select(Vacancy)
        .where(
            Vacancy.archived == False,
            Vacancy.id.notin_(already_recommended) if already_recommended else True,
        )
        .order_by(Vacancy.published_at.desc())
        .limit(200)
    )
    scored = []
    for v in candidates_q.scalars().all():
        score = _simple_skill_match(resume_text, v)
        if score > 0:
            scored.append((v, score))
    scored.sort(key=lambda x: x[1], reverse=True)
    return scored[:slots]


async def _refresh_recommendations(db: AsyncSession, user: User, viewed_rec_set: set, today_str: str, now: datetime) -> list:
    if not user.resume_text or not user.resume_text.strip():
        return []

    rec_list = list(user.recommended_vacancy_ids or [])
    current_rec_ids = set(rec_list[-5:]) if len(rec_list) >= 5 else set(rec_list)

    viewed_vacancy_ids = {vid for vid in current_rec_ids if _make_id("rec", vid, today_str) in viewed_rec_set}
    slots_to_fill = len(viewed_vacancy_ids) if current_rec_ids else 5

    if slots_to_fill == 0 and current_rec_ids:
        return await _show_current_recs(db, current_rec_ids, user.resume_text, today_str, now)

    return await _replace_viewed_recs(db, user, rec_list, current_rec_ids, viewed_vacancy_ids, slots_to_fill, today_str, now)


async def _show_current_recs(db: AsyncSession, current_rec_ids: set, resume_text: str, today_str: str, now: datetime) -> list:
    current_q = await db.execute(select(Vacancy).where(Vacancy.id.in_(current_rec_ids)))
    return [
        _vacancy_to_rec_notification(v, _simple_skill_match(resume_text, v), today_str, now)
        for v in current_q.scalars().all()
    ]


async def _replace_viewed_recs(
    db: AsyncSession, user: User, rec_list: list, current_rec_ids: set,
    viewed_vacancy_ids: set, slots_to_fill: int, today_str: str, now: datetime,
) -> list:
    keep_ids = current_rec_ids - viewed_vacancy_ids
    keep_vacancies = []
    if keep_ids:
        keep_q = await db.execute(select(Vacancy).where(Vacancy.id.in_(keep_ids)))
        keep_vacancies = keep_q.scalars().all()

    already_recommended = set(user.recommended_vacancy_ids or [])
    new_picks = await _score_candidates(db, user.resume_text, already_recommended, slots_to_fill)

    final_vacancies = [(v, _simple_skill_match(user.resume_text, v)) for v in keep_vacancies]
    final_vacancies.extend(new_picks)
    final_vacancies.sort(key=lambda x: x[1], reverse=True)

    new_current_ids = [v.id for v, _ in final_vacancies]
    history = rec_list[:-5] if len(rec_list) > 5 else []
    history.extend(viewed_vacancy_ids)
    updated_list = history + new_current_ids
    if len(updated_list) > 500:
        updated_list = updated_list[-500:]
    user.recommended_vacancy_ids = updated_list
    await db.commit()

    return [_vacancy_to_rec_notification(v, score, today_str, now) for v, score in final_vacancies]


async def _invitation_notifications(db: AsyncSession, user: User, now: datetime) -> list:
    if user.is_employer or user.is_admin:
        return []
    pending_invs = await db.execute(
        select(InterviewInvitation)
        .where(InterviewInvitation.candidate_id == user.id, InterviewInvitation.status == "pending")
        .order_by(InterviewInvitation.created_at.desc())
        .limit(10)
    )
    results = []
    for inv in pending_invs.scalars().all():
        vacancy_r = await db.execute(select(Vacancy.title, Vacancy.company).where(Vacancy.id == inv.vacancy_id))
        vacancy_row = vacancy_r.first()
        company_r = await db.execute(
            select(CompanyProfile.company_name).where(CompanyProfile.user_id == inv.employer_id)
        )
        company_name = company_r.scalar_one_or_none()
        vacancy_title = vacancy_row[0] if vacancy_row else "Вакансия"
        vacancy_company = company_name or (vacancy_row[1] if vacancy_row else "")
        msg_suffix = f" — {inv.message[:80]}" if inv.message else ""
        results.append({
            "id": _make_id("invitation", str(inv.id)),
            "type": "invitation",
            "title": f"Приглашение: {vacancy_title}",
            "description": f"{vacancy_company} приглашает вас на собеседование{msg_suffix}",
            "time": inv.created_at.isoformat() if inv.created_at else now.isoformat(),
            "url": "/invitations",
        })
    return results


@router.get("")
async def get_notifications(
    viewed_rec_ids: str = "",
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    now = datetime.utcnow()
    week_ago = now - timedelta(days=7)
    two_weeks_ago = now - timedelta(days=14)
    today_str = now.strftime("%Y-%m-%d")
    viewed_rec_set = set(v.strip() for v in viewed_rec_ids.split(",") if v.strip())

    notifications = []

    new_vac = await _new_vacancies_notification(db, user, week_ago, now)
    if new_vac:
        notifications.append(new_vac)

    salary = await _salary_trend_notification(db, week_ago, two_weeks_ago, now)
    if salary:
        notifications.append(salary)

    trending = await _trending_skill_notification(db, week_ago, now)
    if trending:
        notifications.append(trending)

    direction = await _direction_notification(db, user, week_ago, now)
    if direction:
        notifications.append(direction)

    total_q = await db.execute(select(func.count()).where(Vacancy.archived == False))
    total = total_q.scalar() or 0
    milestone = _milestone_notification(total, now)
    if milestone:
        notifications.append(milestone)

    notifications.extend(await _refresh_recommendations(db, user, viewed_rec_set, today_str, now))
    notifications.extend(await _invitation_notifications(db, user, now))

    return notifications
