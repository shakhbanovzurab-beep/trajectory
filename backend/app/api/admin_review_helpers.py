"""Helpers for admin company-review import: parsing, scoring, DB setup."""
from datetime import datetime

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models.user import User
from app.services.company_review_service import normalize_company, validate_imported_review

ADMIN_IMPORT_USER_ID = "admin-import"


def parse_created_at(date_str: str | None) -> datetime | None:
    if not date_str:
        return None
    try:
        return datetime.strptime(date_str, "%d.%m.%Y")
    except ValueError:
        return None


def parse_rating(value: str | int | None) -> float | None:
    """Parse 'N/10' or plain int → float 0-10, else None."""
    if value is None:
        return None
    s = str(value).strip()
    if "/" in s:
        s = s.split("/")[0].strip()
    try:
        v = float(s)
        return max(0.0, min(10.0, v))
    except ValueError:
        return None


def blend_quality_score(ai_score: float, entry: dict) -> float:
    """91% weight from explicit human ratings, 9% from AI text score."""
    rating = parse_rating(entry.get("company_rating"))
    recommend = parse_rating(entry.get("recommendation_likelihood"))
    if rating is None and recommend is None:
        return ai_score
    parts = [r for r in (rating, recommend) if r is not None]
    structured = sum(parts) / len(parts) * 10
    return round(0.91 * structured + 0.09 * ai_score, 1)


async def process_one_review(entry: dict, idx: int) -> dict | None:  # noqa: ARG001
    """Validate one review via DeepSeek and build DB fields."""
    company = entry.get("company", "").strip()
    job_title = entry.get("position", "").strip()
    qa_pairs = entry.get("qa", [])
    if not company or not qa_pairs:
        return None

    validation = await validate_imported_review(entry)
    per_q = validation.get("per_question", [])
    enriched = _enrich_qa(qa_pairs, per_q)

    metrics = dict(validation.get("metrics", {}))
    rating = parse_rating(entry.get("company_rating"))
    if rating is not None:
        metrics["satisfaction"] = round(rating * 10)

    blended_score = blend_quality_score(validation["quality_score"], entry)
    return {
        "company_name": company,
        "company_name_normalized": normalize_company(company),
        "job_title": job_title,
        "answers": enriched,
        "metrics": metrics,
        "quality_score": blended_score,
        "is_valid": validation["is_valid"],
        "created_at": parse_created_at(entry.get("date")),
    }


def _enrich_qa(qa_pairs: list, per_q: list) -> list:
    enriched = []
    for i, qa in enumerate(qa_pairs):
        enriched.append({
            "question": qa["question"],
            "answer": qa["answer"],
            "score": per_q[i]["score"] if i < len(per_q) else 50,
            "flag": per_q[i].get("flag", "ok") if i < len(per_q) else "ok",
        })
    return enriched


async def ensure_import_user(db: AsyncSession) -> None:
    """Create system user for imports if not exists."""
    existing = await db.execute(select(User).where(User.id == ADMIN_IMPORT_USER_ID))
    if not existing.scalar_one_or_none():
        system_user = User(
            id=ADMIN_IMPORT_USER_ID,
            email="admin-import@system.local",
            name="Импорт отзывов",
            is_verified=True,
            is_blocked=False,
        )
        db.add(system_user)
        await db.flush()

    await db.execute(text("DROP INDEX IF EXISTS ix_cr_user_company"))
    await db.execute(text(
        "CREATE INDEX IF NOT EXISTS ix_cr_user_company_non_uniq "
        "ON company_reviews (user_id, company_name_normalized)",
    ))
    await db.flush()
