"""Daily cron: notify users about new matching vacancies via push."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta

from sqlalchemy import select, text

from app.database import async_session
from app.models.user import User
from app.models.vacancy import Vacancy

logger = logging.getLogger(__name__)

_SCORE_THRESHOLD = 0.25  # cosine distance — lower = more similar
_MAX_VACANCIES = 5
_LOOKBACK_HOURS = 24


async def send_vacancy_digest() -> None:
    """Find users with embeddings, match new vacancies, send push."""
    cutoff = datetime.utcnow() - timedelta(hours=_LOOKBACK_HOURS)
    async with async_session() as db:
        users = await _get_users_with_embeddings(db)
        if not users:
            return

        new_count = await _count_new_vacancies(db, cutoff)
        if new_count == 0:
            logger.info("Digest: no new vacancies since %s", cutoff)
            return

        logger.info("Digest: %d new vacancies, checking %d users", new_count, len(users))
        sent = 0
        for user_id, in users:
            matches = await _find_matches_for_user(db, user_id, cutoff)
            if matches:
                await _send_digest_push(db, user_id, matches)
                sent += 1
        logger.info("Digest: sent to %d users", sent)


async def _get_users_with_embeddings(db) -> list:
    result = await db.execute(
        select(User.id)
        .where(User.embedding.isnot(None), User.is_employer.is_(False))
    )
    return result.fetchall()


async def _count_new_vacancies(db, cutoff: datetime) -> int:
    result = await db.execute(
        select(Vacancy.id)
        .where(
            Vacancy.archived.is_(False),
            Vacancy.embedding.isnot(None),
            Vacancy.published_at >= cutoff,
        )
        .limit(1)
    )
    return 1 if result.first() else 0


async def _find_matches_for_user(
    db, user_id: str, cutoff: datetime,
) -> list[tuple[str, str, float]]:
    """Return list of (vacancy_id, title, distance) for top matches."""
    result = await db.execute(
        text("""
            SELECT v.id, v.title, v.company,
                   v.embedding <=> u.embedding AS dist
            FROM vacancies v, users u
            WHERE u.id = :uid
              AND v.archived = false
              AND v.embedding IS NOT NULL
              AND v.published_at >= :cutoff
              AND (v.embedding <=> u.embedding) < :threshold
            ORDER BY dist
            LIMIT :lim
        """),
        {
            "uid": user_id,
            "cutoff": cutoff,
            "threshold": _SCORE_THRESHOLD,
            "lim": _MAX_VACANCIES,
        },
    )
    return [(r[0], r[1], r[2]) for r in result.fetchall()]


async def _send_digest_push(
    db, user_id: str, matches: list[tuple[str, str, float]],
) -> None:
    from app.services.push_service import send_push_to_user

    count = len(matches)
    titles = [m[1] for m in matches[:3]]
    body = ", ".join(titles)
    if count > 3:
        body += f" и ещё {count - 3}"

    await send_push_to_user(
        db, user_id,
        title=f"Новые вакансии для вас ({count})",
        body=body,
        url="/recommendations",
    )
