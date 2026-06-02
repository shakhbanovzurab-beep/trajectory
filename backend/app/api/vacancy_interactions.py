"""Track user interactions with vacancies for behavioral recommendation signals."""

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select, func, text
from sqlalchemy import delete as sa_delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.vacancy import Vacancy
from app.models.vacancy_interaction import VacancyInteraction
from app.models.interview_invitation import InterviewInvitation
from app.models.resume_view import ResumeView
from app.services.auth_service import get_current_user

router = APIRouter(tags=["interactions"])

# link_click / apply_started added for richer behavioural signals fed to recsys
# (in-vacancy link follows, and abandoned-application detection).
VALID_ACTIONS = frozenset({
    "view", "apply", "skip", "hide", "hide_direction", "link_click", "apply_started",
})


class InteractionRequest(BaseModel):
    vacancy_id: str
    action: str


@router.post("/interactions")
async def track_interaction(
    req: InteractionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Record a user interaction (view, apply, skip, hide) with a vacancy."""
    if req.action not in VALID_ACTIONS:
        raise HTTPException(status_code=400, detail="Invalid action")
    interaction = VacancyInteraction(
        user_id=user.id, vacancy_id=req.vacancy_id, action=req.action,
    )
    db.add(interaction)
    await db.commit()

    # Outcome capture for apply action (Phase 1)
    if req.action == "apply":
        from app.services.outcome_capture_service import record_outcome
        await record_outcome(db, user.id, req.vacancy_id, "applied", "student")
        await db.commit()

    return {"ok": True}


@router.get("/interactions/hidden")
async def list_hidden(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return IDs of vacancies the user has hidden."""
    result = await db.execute(
        select(VacancyInteraction.vacancy_id)
        .where(VacancyInteraction.user_id == user.id, VacancyInteraction.action == "hide")
    )
    return [row[0] for row in result.fetchall()]


@router.get("/interactions/hidden-directions")
async def list_hidden_directions(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return directions the user has blocked."""
    result = await db.execute(
        select(VacancyInteraction.vacancy_id)
        .where(VacancyInteraction.user_id == user.id, VacancyInteraction.action == "hide_direction")
    )
    return [row[0] for row in result.fetchall()]


@router.delete("/interactions/hidden-directions/{direction}")
async def unhide_direction(
    direction: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove a direction from the user's block list."""
    await db.execute(
        sa_delete(VacancyInteraction).where(
            VacancyInteraction.user_id == user.id,
            VacancyInteraction.vacancy_id == direction,
            VacancyInteraction.action == "hide_direction",
        )
    )
    await db.commit()
    return {"ok": True}


@router.get("/interactions/tracker")
async def application_tracker(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Unified application tracker combining external + internal applies."""
    items = []
    items.extend(await _external_applies(db, user.id))
    items.extend(await _internal_applies(db, user.id))
    items.sort(key=lambda x: x["applied_at"], reverse=True)
    return items


async def _external_applies(db: AsyncSession, user_id: str) -> list[dict]:
    """Track external applies (HH) from VacancyInteraction."""
    result = await db.execute(
        select(VacancyInteraction.vacancy_id, VacancyInteraction.created_at)
        .where(VacancyInteraction.user_id == user_id, VacancyInteraction.action == "apply")
        .order_by(VacancyInteraction.created_at.desc())
        .limit(50)
    )
    rows = result.fetchall()
    if not rows:
        return []

    vac_ids = [r[0] for r in rows]
    vac_map = await _load_vacancy_map(db, vac_ids)

    items = []
    for vid, applied_at in rows:
        v = vac_map.get(vid)
        if not v:
            continue
        items.append(_build_tracker_item(v, "applied", "external", applied_at))
    return items


async def _internal_applies(db: AsyncSession, user_id: str) -> list[dict]:
    """Track internal applies from InterviewInvitation."""
    result = await db.execute(
        select(InterviewInvitation)
        .where(
            InterviewInvitation.candidate_id == user_id,
            InterviewInvitation.initiated_by == "candidate",
        )
        .order_by(InterviewInvitation.created_at.desc())
        .limit(50)
    )
    invitations = result.scalars().all()
    if not invitations:
        return []

    vac_ids = [inv.vacancy_id for inv in invitations]
    vac_map = await _load_vacancy_map(db, vac_ids)

    items = []
    for inv in invitations:
        v = vac_map.get(inv.vacancy_id)
        if not v:
            continue
        items.append(_build_tracker_item(v, inv.status, "internal", inv.created_at))
    return items


async def _load_vacancy_map(db: AsyncSession, vac_ids: list[str]) -> dict:
    """Load vacancy info for a list of IDs."""
    result = await db.execute(
        select(Vacancy.id, Vacancy.title, Vacancy.company, Vacancy.direction, Vacancy.url)
        .where(Vacancy.id.in_(vac_ids))
    )
    return {r[0]: r for r in result.fetchall()}


def _build_tracker_item(v, status: str, source: str, applied_at) -> dict:
    return {
        "vacancy_id": v[0], "title": v[1], "company": v[2],
        "direction": v[3], "url": v[4],
        "status": status, "source": source,
        "applied_at": applied_at.isoformat() if applied_at else "",
    }


# ── Resume Views (seeker analytics) ─────────────────────────────


@router.get("/resume-views")
async def get_resume_views(
    days: int = Query(default=30, ge=1, le=365),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return resume view history for the current user (hh.ru-style)."""
    views = await _fetch_resume_views(db, user.id, days)
    chart = await _build_views_chart(db, user.id, days)
    total = await _count_total_views(db, user.id)
    return {"total": total, "chart": chart, "views": views}


async def _fetch_resume_views(
    db: AsyncSession, user_id: str, days: int,
) -> list[dict]:
    """Fetch recent resume views with company names."""
    result = await db.execute(
        select(
            ResumeView.company_name,
            ResumeView.created_at,
        )
        .where(
            ResumeView.candidate_id == user_id,
            ResumeView.created_at >= func.now() - text(f"interval '{days} days'"),
        )
        .order_by(ResumeView.created_at.desc())
        .limit(200)
    )
    return [
        {"company": row[0] or "Unknown", "viewed_at": row[1].isoformat()}
        for row in result.fetchall()
    ]


async def _build_views_chart(
    db: AsyncSession, user_id: str, days: int,
) -> list[dict]:
    """Aggregate daily view counts for chart."""
    result = await db.execute(
        select(
            func.date(ResumeView.created_at).label("day"),
            func.count().label("count"),
        )
        .where(
            ResumeView.candidate_id == user_id,
            ResumeView.created_at >= func.now() - text(f"interval '{days} days'"),
        )
        .group_by(func.date(ResumeView.created_at))
        .order_by(func.date(ResumeView.created_at))
    )
    return [
        {"date": str(row[0]), "count": row[1]}
        for row in result.fetchall()
    ]


async def _count_total_views(db: AsyncSession, user_id: str) -> int:
    """Total resume views for all time."""
    result = await db.execute(
        select(func.count()).where(ResumeView.candidate_id == user_id)
    )
    return result.scalar() or 0
