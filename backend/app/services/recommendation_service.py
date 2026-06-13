"""Vacancy recommendation via pgvector semantic search + multi-signal re-ranking.

The scorer dispatches to construction-domain signals when a vacancy has
``position_type`` or ``required_tools`` populated (Phase 1). Otherwise it
falls back to the original DS-oriented 8-signal heuristic.
"""

import io
import logging
import re
from datetime import datetime, timezone

import pdfplumber
from docx import Document
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.vacancy import Vacancy
from app.models.vacancy_interaction import VacancyInteraction
from app.models.favorite_vacancy import FavoriteVacancy
from app.models.interview_invitation import InterviewInvitation
from app.schemas.vacancy import VacancySchema
from app.services.embedding_service import embed_text_async
from app.services.cache_service import cache_get, cache_set
from app.services.recommendation.construction_signals import (
    tool_overlap_score,
    normative_overlap_score,
    documentation_section_match,
    course_match,
    work_format_match,
    object_type_overlap,
    direction_match,
    compute_construction_score,
)

logger = logging.getLogger(__name__)

_TAG_RE = re.compile(r"<[^>]+>")

# Onboarding slug → vacancy direction names in DB
_DIRECTION_MAP: dict[str, list[str]] = {
    "data_science": ["Data Scientist"],
    "ml_engineering": ["ML Engineer", "Deep Learning Engineer"],
    "data_analytics": ["Data Analyst", "BI Analyst"],
    "data_engineering": ["Data Engineer"],
    "nlp_llm": ["NLP Engineer", "LLM Engineer"],
    "computer_vision": ["CV Engineer"],
    "mlops": ["MLOps Engineer"],
    "recsys": ["RecSys Engineer"],
    "time_series": ["Time Series Specialist"],
}

# ── Resume text extraction ────────────────────────────────────


def extract_text_from_pdf(file_bytes: bytes) -> str:
    with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
        return "\n".join(page.extract_text() or "" for page in pdf.pages)


def extract_text_from_docx(file_bytes: bytes) -> str:
    doc = Document(io.BytesIO(file_bytes))
    return "\n".join(p.text for p in doc.paragraphs)


def extract_text(filename: str, file_bytes: bytes) -> str:
    if filename.lower().endswith(".pdf"):
        return extract_text_from_pdf(file_bytes)
    if filename.lower().endswith((".docx", ".doc")):
        return extract_text_from_docx(file_bytes)
    return file_bytes.decode("utf-8", errors="ignore")


# ── Scoring helpers ──────────────────────────────────────────


def _resolve_directions(slug: str) -> list[str]:
    """Convert onboarding slug to DB direction names."""
    return _DIRECTION_MAP.get(slug, [])


def _skill_overlap(vac_skills: list[str], user_skills: set[str], resume_lower: str):
    """Return (matched skills list, overlap ratio 0-1)."""
    if not vac_skills:
        return [], 0.0
    matched = []
    for s in vac_skills:
        sl = s.lower()
        if sl in user_skills or sl in resume_lower:
            matched.append(s)
    return matched, len(matched) / len(vac_skills)


def _experience_match(vac_exp: str, user_exp: str) -> float:
    """Return 0.0-1.0 based on experience level compatibility."""
    exp_order = ["noExperience", "between1And3", "between3And6", "moreThan6"]
    exp_alias = {"junior": 0, "middle": 1, "senior": 2, "lead": 3}
    vi = exp_order.index(vac_exp) if vac_exp in exp_order else -1
    ui = exp_alias.get(user_exp, -1)
    if vi < 0 or ui < 0:
        return 0.5
    diff = abs(vi - ui)
    return [1.0, 0.7, 0.3, 0.1][min(diff, 3)]


def _salary_match(vacancy: Vacancy, desired_salary: str | None) -> float:
    """Return 0.0-1.0 based on salary compatibility."""
    if not desired_salary or (not vacancy.salary_from and not vacancy.salary_to):
        return 0.5
    salary_ranges = {
        "under_100k": 80000, "100k_200k": 150000, "200k_350k": 275000,
        "350k_500k": 425000, "over_500k": 600000,
    }
    desired = salary_ranges.get(desired_salary)
    if not desired:
        return 0.5
    vac_mid = _vacancy_salary_mid(vacancy)
    if not vac_mid:
        return 0.5
    ratio = vac_mid / desired
    if 0.8 <= ratio <= 1.5:
        return 1.0
    if 0.5 <= ratio <= 2.0:
        return 0.6
    return 0.2


def _freshness_score(published_at: datetime) -> float:
    """Decay score: 1.0 for today, ~0.5 at 30 days, ~0.2 at 90 days."""
    now = datetime.now(timezone.utc)
    pub = published_at.replace(tzinfo=timezone.utc) if not published_at.tzinfo else published_at
    days = max((now - pub).days, 0)
    return 1.0 / (1.0 + days / 30.0)


def _vacancy_salary_mid(vacancy: Vacancy) -> int | None:
    sf = vacancy.salary_from or 0
    st = vacancy.salary_to or 0
    if sf and st:
        return (sf + st) // 2
    return sf or st or None


def _compute_score(
    cosine_dist: float, skill_ratio: float,
    dir_match: bool, exp_score: float, sal_score: float,
    freshness: float, behavioral: float, employer_fit: float,
) -> int:
    """Composite score from 8 signals (0-100).

    Weights: semantic 20%, skills 25%, direction 15%, experience 8%,
    salary 7%, freshness 10%, behavioral 10%, employer_fit 5%.
    """
    semantic = max(0.0, 1.0 - cosine_dist)
    sem_norm = min(max((semantic - 0.75) / 0.20, 0.0), 1.0)

    raw = (
        sem_norm * 0.20
        + skill_ratio * 0.25
        + (1.0 if dir_match else 0.0) * 0.15
        + exp_score * 0.08
        + sal_score * 0.07
        + freshness * 0.10
        + behavioral * 0.10
        + employer_fit * 0.05
    )
    return min(int(raw * 100), 99)


# ── Explanation builders ─────────────────────────────────────


def _build_explanation(
    matched_skills: list[str], dir_match: bool,
    exp_score: float, sal_score: float, vacancy: Vacancy,
) -> str:
    """Build a concise, argumentative explanation (DS-legacy path)."""
    reasons = []

    if matched_skills:
        top = matched_skills[:4]
        reasons.append(f"ваши навыки {', '.join(top)} востребованы в этой роли")

    if dir_match:
        reasons.append(f"совпадает с вашим направлением ({vacancy.direction})")

    if exp_score >= 0.7:
        reasons.append("уровень опыта соответствует требованиям")

    if sal_score >= 0.8 and _vacancy_salary_mid(vacancy):
        reasons.append("зарплата в рамках ваших ожиданий")

    if not reasons:
        reasons.append("тематика вакансии совпадает с вашим профилем")

    reasons[0] = reasons[0][0].upper() + reasons[0][1:]
    return "; ".join(reasons)


def _build_construction_explanation(
    tool_sc: float,
    doc_sc: float,
    norm_sc: float,
    dir_sc: float,
    course_sc: float,
    obj_sc: float,
    vacancy: Vacancy,
    matched_tool_count: int = 0,
    total_tool_count: int = 0,
) -> str:
    """Explanation with construction-specific highlights."""
    reasons = []

    if tool_sc >= 0.6 and total_tool_count > 0:
        reasons.append(f"у вас {matched_tool_count}/{total_tool_count} нужных инструментов")
    elif tool_sc == 0.0 and total_tool_count > 0:
        reasons.append("не хватает обязательного инструмента")

    if doc_sc >= 1.0:
        sections = vacancy.documentation_section or []
        if sections:
            reasons.append(f"совпадение по разделам ({', '.join(sections[:2])})")

    if dir_sc >= 1.0:
        reasons.append(f"роль совпадает с вашей целью ({vacancy.direction})")

    if course_sc >= 1.0:
        reasons.append("ваш курс подходит")

    if norm_sc >= 0.5:
        reasons.append("знание нормативных документов совпадает")

    if obj_sc >= 0.5:
        reasons.append("тип объекта совпадает с вашими интересами")

    if not reasons:
        reasons.append("тематика вакансии совпадает с вашим профилем")

    reasons[0] = reasons[0][0].upper() + reasons[0][1:]
    return "; ".join(reasons)


# ── Behavioral & employer signals (DB queries) ──────────────


async def _load_user_signals(
    db: AsyncSession, user_id: str,
) -> tuple[set[str], set[str], set[str], set[str]]:
    """Load sets of vacancy IDs the user has interacted with.

    Returns (positive_ids, negative_ids, hidden_ids, blocked_directions).
    """
    result = await db.execute(
        select(VacancyInteraction.vacancy_id, VacancyInteraction.action)
        .where(VacancyInteraction.user_id == user_id)
    )
    interactions = result.fetchall()

    positive: set[str] = set()
    negative: set[str] = set()
    hidden: set[str] = set()
    blocked_dirs: set[str] = set()
    for vid, action in interactions:
        if action in ("view", "apply"):
            positive.add(vid)
        elif action == "skip":
            negative.add(vid)
        elif action == "hide":
            hidden.add(vid)
            negative.add(vid)
        elif action == "hide_direction":
            blocked_dirs.add(vid)  # vid stores direction name

    # Favorites count as strong positive
    fav_result = await db.execute(
        select(FavoriteVacancy.vacancy_id)
        .where(FavoriteVacancy.user_id == user_id)
    )
    for (vid,) in fav_result.fetchall():
        positive.add(vid)

    return positive, negative, hidden, blocked_dirs


async def _load_positive_directions(
    db: AsyncSession, positive_ids: set[str],
) -> dict[str, int]:
    """Count how many positive interactions per direction."""
    if not positive_ids:
        return {}
    result = await db.execute(
        select(Vacancy.direction, func.count())
        .where(Vacancy.id.in_(positive_ids))
        .group_by(Vacancy.direction)
    )
    return {row[0]: row[1] for row in result.fetchall()}


def _behavioral_score(
    vacancy_id: str, direction: str,
    positive_ids: set[str], negative_ids: set[str],
    pos_dir_counts: dict[str, int],
) -> float:
    """Score 0-1 based on user's past behavior."""
    if vacancy_id in negative_ids:
        return 0.0
    if vacancy_id in positive_ids:
        return 1.0
    # Boost if user likes this direction
    total = sum(pos_dir_counts.values()) or 1
    dir_ratio = pos_dir_counts.get(direction, 0) / total
    return min(0.3 + dir_ratio * 0.7, 1.0)


async def _load_employer_fit(
    db: AsyncSession, user_id: str, vacancy_ids: list[str],
) -> dict[str, float]:
    """Score how likely each vacancy's employer would invite this user's profile.

    Based on whether the employer has previously invited users with
    similar direction/skills via InterviewInvitation.
    """
    if not vacancy_ids:
        return {}

    # Get employer_id for each vacancy
    vac_result = await db.execute(
        select(Vacancy.id, Vacancy.created_by)
        .where(Vacancy.id.in_(vacancy_ids), Vacancy.created_by.isnot(None))
    )
    vac_employers = {row[0]: row[1] for row in vac_result.fetchall()}
    if not vac_employers:
        return {}

    employer_ids = set(vac_employers.values())

    # Count invitations per employer
    inv_result = await db.execute(
        select(
            InterviewInvitation.employer_id,
            func.count(InterviewInvitation.id),
        )
        .where(InterviewInvitation.employer_id.in_(employer_ids))
        .group_by(InterviewInvitation.employer_id)
    )
    inv_counts = {row[0]: row[1] for row in inv_result.fetchall()}

    scores: dict[str, float] = {}
    for vid, emp_id in vac_employers.items():
        count = inv_counts.get(emp_id, 0)
        # More invitations = more active employer = higher fit
        scores[vid] = min(0.3 + count * 0.1, 1.0)

    return scores


# ── Vector search ────────────────────────────────────────────


async def _vector_search(
    db: AsyncSession, query_text: str,
    directions: list[str] | None = None, pool_size: int = 50,
) -> list[tuple[Vacancy, float]]:
    """Find closest vacancies by embedding similarity, optionally filtered by direction."""
    try:
        query_vec = await embed_text_async(query_text[:3000])
    except Exception:
        # Model unavailable (download/load failure, OOM-restart): degrade to no
        # vector matches instead of failing the whole request with a 502/500.
        logger.warning("Embedding unavailable; skipping vector search", exc_info=True)
        return []

    stmt = (
        select(Vacancy, Vacancy.embedding.cosine_distance(query_vec).label("dist"))
        .where(Vacancy.archived.is_(False), Vacancy.embedding.isnot(None))
    )
    if directions:
        stmt = stmt.where(Vacancy.direction.in_(directions))

    stmt = stmt.order_by("dist").limit(pool_size)
    result = await db.execute(stmt)
    return [(row[0], row[1]) for row in result.all()]


def _vacancy_to_rec(v: Vacancy, score: int, explanation: str) -> dict:
    return {
        "vacancy": VacancySchema(
            id=v.id, title=v.title, company=v.company,
            salary_from=v.salary_from, salary_to=v.salary_to,
            experience=v.experience, key_skills=v.key_skills or [],
            area=v.area, published_at=v.published_at.isoformat(),
            url=v.url, direction=v.direction,
        ),
        "match_score": score,
        "explanation": explanation,
    }


# ── Public API ────────────────────────────────────────────────


async def get_recommendations(
    db: AsyncSession, file_bytes: bytes, filename: str,
    page: int = 1, limit: int = 20,
    onboarding: dict | None = None, user_id: str | None = None,
) -> list[dict]:
    resume_text = extract_text(filename, file_bytes)
    if not resume_text.strip():
        return []
    return await get_recommendations_from_text(
        db, resume_text, page=page, limit=limit,
        onboarding=onboarding, user_id=user_id,
    )


def _parse_onboarding(
    resume_text: str, direction: str | None, onboarding: dict | None,
) -> tuple[set[str], list[str], str, str | None, str]:
    """Extract user signals from onboarding data and resume."""
    onb = onboarding or {}
    onb_skills = onb.get("skills", [])
    user_skills = {s.lower() for s in onb_skills} if isinstance(onb_skills, list) else set()
    user_dir_slug = direction or onb.get("desired_direction", "")
    target_dirs = _resolve_directions(user_dir_slug)
    user_exp = onb.get("experience_level", "")
    user_salary = onb.get("salary_expectation")
    return user_skills, target_dirs, user_exp, user_salary, resume_text.lower()


def _build_query(
    target_dirs: list[str], user_skills: set[str], resume_text: str,
) -> str:
    """Compose embedding query from direction + skills + resume."""
    parts = []
    if target_dirs:
        parts.append(" ".join(target_dirs))
    if user_skills:
        parts.append(", ".join(list(user_skills)[:15]))
    parts.append(resume_text[:2000])
    return " | ".join(parts)


async def _search_with_fallback(
    db: AsyncSession, query_text: str, target_dirs: list[str],
) -> list[tuple[Vacancy, float]]:
    """Vector search with direction filter, falling back to all if too few."""
    matches = await _vector_search(db, query_text, target_dirs or None, pool_size=50)
    if len(matches) >= 20 or not target_dirs:
        return matches
    extra = await _vector_search(db, query_text, None, pool_size=50)
    seen = {v.id for v, _ in matches}
    for v, dist in extra:
        if v.id not in seen:
            matches.append((v, dist))
            seen.add(v.id)
        if len(matches) >= 50:
            break
    return matches


_CACHE_TTL = 300  # 5 minutes


async def get_recommendations_from_text(
    db: AsyncSession,
    resume_text: str,
    direction: str | None = None,
    page: int = 1,
    limit: int = 20,
    onboarding: dict | None = None,
    user_id: str | None = None,
) -> list[dict]:
    if not resume_text.strip():
        return []

    # Check cache for this user + page
    cache_key = _rec_cache_key(user_id, direction, page, limit)
    if cache_key:
        cached = await cache_get(cache_key)
        if cached:
            return cached

    result = await _compute_recommendations(
        db, resume_text, direction, page, limit, onboarding, user_id,
    )

    if cache_key:
        await cache_set(cache_key, result, _CACHE_TTL)
    return result


def _rec_cache_key(
    user_id: str | None, direction: str | None, page: int, limit: int,
) -> str | None:
    if not user_id:
        return None
    return f"recs:{user_id}:{direction or ''}:{page}:{limit}"


async def _compute_recommendations(
    db: AsyncSession,
    resume_text: str, direction: str | None,
    page: int, limit: int,
    onboarding: dict | None, user_id: str | None,
) -> list[dict]:
    """Core recommendation logic without cache layer."""
    user_skills, target_dirs, user_exp, user_salary, resume_lower = (
        _parse_onboarding(resume_text, direction, onboarding)
    )
    query_text = _build_query(target_dirs, user_skills, resume_text)
    matches = await _search_with_fallback(db, query_text, target_dirs)
    if not matches:
        return []

    behav = await _load_behavior(db, user_id, matches)

    if behav.hidden or behav.blocked_dirs:
        matches = [
            (v, d) for v, d in matches
            if v.id not in behav.hidden and v.direction not in behav.blocked_dirs
        ]

    # Load construction profile for domain-aware scoring (Phase 1).
    construction_profile = await _load_construction_profile(db, user_id)

    scored = _rank_matches(
        matches, user_skills, resume_lower, target_dirs,
        user_exp, user_salary, behav, construction_profile,
    )
    start = (page - 1) * limit
    page_items = scored[start: start + limit]
    return [_vacancy_to_rec(v, sc, ex) for v, sc, ex in page_items]


class _BehaviorData:
    """Container for preloaded behavioral and employer signals."""
    __slots__ = ("positive", "negative", "hidden", "blocked_dirs", "pos_dirs", "emp_fit")

    def __init__(self):
        self.positive: set[str] = set()
        self.negative: set[str] = set()
        self.hidden: set[str] = set()
        self.blocked_dirs: set[str] = set()
        self.pos_dirs: dict[str, int] = {}
        self.emp_fit: dict[str, float] = {}


async def _load_behavior(
    db: AsyncSession, user_id: str | None,
    matches: list[tuple[Vacancy, float]],
) -> _BehaviorData:
    """Preload all behavioral data in parallel-friendly queries."""
    data = _BehaviorData()
    if not user_id:
        return data

    data.positive, data.negative, data.hidden, data.blocked_dirs = await _load_user_signals(db, user_id)
    data.pos_dirs = await _load_positive_directions(db, data.positive)
    vacancy_ids = [v.id for v, _ in matches]
    data.emp_fit = await _load_employer_fit(db, user_id, vacancy_ids)
    return data


async def _load_construction_profile(
    db: AsyncSession, user_id: str | None,
) -> dict | None:
    """Load construction student profile as a flat dict for the scorer.

    Returns ``None`` when the user has no construction profile (DS-only user).
    """
    if not user_id:
        return None

    from app.models.construction_student_profile import ConstructionStudentProfile
    from app.models.user import User

    result = await db.execute(
        select(ConstructionStudentProfile).where(
            ConstructionStudentProfile.user_id == user_id,
        )
    )
    profile = result.scalar_one_or_none()
    if not profile:
        return None

    # Also fetch the user's course (stored on users table, Phase 0 column).
    user_r = await db.execute(
        select(User.course).where(User.id == user_id)
    )
    user_course = user_r.scalar_one_or_none()

    return {
        "tool_levels": profile.tool_levels or {},
        "normative_docs": profile.normative_docs or [],
        "documentation_sections": profile.documentation_sections or [],
        "object_types": profile.object_types or [],
        "target_roles": profile.target_roles or [],
        "work_format": profile.work_format or [],
        "course": user_course,
    }


def _rank_matches(
    matches: list[tuple[Vacancy, float]],
    user_skills: set[str], resume_lower: str,
    target_dirs: list[str], user_exp: str, user_salary: str | None,
    behav: _BehaviorData,
    construction_profile: dict | None = None,
) -> list[tuple[Vacancy, int, str]]:
    """Re-rank with composite scoring + MMR diversity."""
    scored = []
    for v, dist in matches:
        signals = _score_vacancy(
            v, dist, user_skills, resume_lower,
            target_dirs, user_exp, user_salary, behav,
            construction_profile,
        )
        scored.append(signals)

    scored.sort(key=lambda x: x[1], reverse=True)
    return _mmr_rerank(scored)


def _mmr_rerank(
    items: list[tuple[Vacancy, int, str]], lam: float = 0.7,
) -> list[tuple[Vacancy, int, str]]:
    """Maximal Marginal Relevance: balance relevance vs diversity.

    Uses company + direction as diversity signal (not embeddings — fast).
    lam=0.7 means 70% relevance, 30% diversity.
    """
    if len(items) <= 2:
        return items

    selected: list[tuple[Vacancy, int, str]] = [items[0]]
    remaining = list(items[1:])

    while remaining:
        best_idx = _pick_next_mmr(selected, remaining, lam)
        selected.append(remaining.pop(best_idx))

    return selected


def _pick_next_mmr(
    selected: list[tuple[Vacancy, int, str]],
    remaining: list[tuple[Vacancy, int, str]],
    lam: float,
) -> int:
    """Pick the candidate with highest MMR score."""
    sel_companies = {s[0].company for s in selected}
    sel_directions = {s[0].direction for s in selected}

    best_idx = 0
    best_mmr = -1.0

    for i, (v, score, _) in enumerate(remaining):
        relevance = score / 100.0
        penalty = 0.0
        if v.company in sel_companies:
            penalty += 0.5
        if v.direction in sel_directions:
            penalty += 0.5
        mmr = lam * relevance - (1.0 - lam) * penalty
        if mmr > best_mmr:
            best_mmr = mmr
            best_idx = i

    return best_idx


def _score_vacancy(
    v: Vacancy, dist: float,
    user_skills: set[str], resume_lower: str,
    target_dirs: list[str], user_exp: str, user_salary: str | None,
    behav: _BehaviorData,
    construction_profile: dict | None = None,
    interaction_count: int = 0,
) -> tuple[Vacancy, int, str]:
    """Compute score and explanation for a single vacancy.

    Dispatch order:
    1. ML ranker — if feature flag + model loaded + user has ≥3 interactions
    2. Construction heuristic — if vacancy has construction fields + profile
    3. DS-legacy heuristic — fallback
    """
    ml_score = _try_ml_score(v, dist, construction_profile, behav, interaction_count)
    if ml_score is not None:
        return (v, ml_score, "ML-ранкер")

    # Construction-domain path
    if (v.position_type or v.required_tools) and construction_profile:
        return _score_vacancy_construction(
            v, dist, behav, construction_profile,
        )
    # DS-legacy path
    return _score_vacancy_ds_legacy(
        v, dist, user_skills, resume_lower,
        target_dirs, user_exp, user_salary, behav,
    )


def _try_ml_score(
    v: Vacancy,
    dist: float,
    construction_profile: dict | None,
    behav: _BehaviorData,
    interaction_count: int,
) -> int | None:
    """Return ML score (0-99) or None if ML is unavailable/cold-start."""
    from app.ml import model_registry, inference as ml_inference
    from app.services.feature_flags import is_flag_enabled_sync

    if not is_flag_enabled_sync("ml_ranker_enabled"):
        return None
    if not model_registry.has_active("ranker_v1"):
        return None
    if interaction_count < 3:
        return None

    profile = construction_profile or {}
    vacancy_dict = _vacancy_to_feature_dict(v)
    behav_sc = _behavioral_score(
        v.id, v.direction, behav.positive, behav.negative, behav.pos_dirs,
    )
    score_raw = ml_inference.score_single(dist, vacancy_dict, profile, behav_sc)
    if score_raw is None:
        return None
    return min(int((score_raw + 5.0) * 10), 99)


def _vacancy_to_feature_dict(v: Vacancy) -> dict:
    """Convert Vacancy ORM object to the dict format expected by feature_builder."""
    from datetime import datetime, timezone
    days_ago = None
    if v.published_at:
        now = datetime.now(timezone.utc)
        pub = v.published_at.replace(tzinfo=timezone.utc) if not v.published_at.tzinfo else v.published_at
        days_ago = max((now - pub).days, 0)
    return {
        "direction": v.direction,
        "position_type": getattr(v, "position_type", None),
        "required_tools": getattr(v, "required_tools", None) or [],
        "required_normatives": getattr(v, "required_normatives", None) or [],
        "documentation_section": getattr(v, "documentation_section", None) or [],
        "work_format": getattr(v, "work_format", None) or [],
        "salary_from": v.salary_from,
        "salary_to": v.salary_to,
        "published_days_ago": days_ago,
    }


def _score_vacancy_ds_legacy(
    v: Vacancy, dist: float,
    user_skills: set[str], resume_lower: str,
    target_dirs: list[str], user_exp: str, user_salary: str | None,
    behav: _BehaviorData,
) -> tuple[Vacancy, int, str]:
    """Original DS-domain 8-signal scorer (kept as baseline/fallback)."""
    matched_skills, skill_ratio = _skill_overlap(v.key_skills or [], user_skills, resume_lower)
    dir_ok = v.direction in target_dirs if target_dirs else False
    exp_sc = _experience_match(v.experience, user_exp)
    sal_sc = _salary_match(v, user_salary)
    fresh = _freshness_score(v.published_at)
    behav_sc = _behavioral_score(v.id, v.direction, behav.positive, behav.negative, behav.pos_dirs)
    emp_sc = behav.emp_fit.get(v.id, 0.5)

    score = _compute_score(dist, skill_ratio, dir_ok, exp_sc, sal_sc, fresh, behav_sc, emp_sc)
    expl = _build_explanation(matched_skills, dir_ok, exp_sc, sal_sc, v)
    return (v, score, expl)


def _score_vacancy_construction(
    v: Vacancy, dist: float,
    behav: _BehaviorData,
    profile: dict,
) -> tuple[Vacancy, int, str]:
    """Construction-domain scorer using 9 signals.

    ``profile`` keys: tool_levels, normative_docs, documentation_sections,
    object_types, target_roles, course, work_format.
    """
    user_tools: dict[str, int] = profile.get("tool_levels", {})
    user_norms: list[str] = profile.get("normative_docs", [])
    user_sections: list[str] = profile.get("documentation_sections", [])
    user_objects: list[str] = profile.get("object_types", [])
    user_roles: list[str] = profile.get("target_roles", [])
    user_course: int | None = profile.get("course")
    user_formats: list[str] = profile.get("work_format", [])

    tool_sc = tool_overlap_score(user_tools, v.required_tools)
    # Hard filter — must tools not met
    if tool_sc == 0.0 and v.required_tools:
        any_must = any(r.get("must") for r in v.required_tools)
        if any_must:
            return (v, 0, "не хватает обязательного инструмента")

    norm_sc = normative_overlap_score(user_norms, v.required_normatives)
    doc_sc = documentation_section_match(user_sections, v.documentation_section)
    course_sc = course_match(v.target_courses, user_course)
    fmt_sc = work_format_match(user_formats, v.work_format)
    obj_sc = object_type_overlap(user_objects, v.object_types)
    dir_sc = direction_match(user_roles, v.direction)
    sal_sc = _salary_match(v, None)  # no salary expectation in construction profile yet
    fresh_sc = _freshness_score(v.published_at)
    behav_sc = _behavioral_score(
        v.id, v.direction, behav.positive, behav.negative, behav.pos_dirs,
    )

    # Hard filter — incompatible work format
    if fmt_sc == 0.0 and v.work_format and user_formats:
        return (v, 0, "формат работы не совпадает")

    # Semantic boost from embedding distance
    semantic = max(0.0, 1.0 - dist)
    sem_norm = min(max((semantic - 0.75) / 0.20, 0.0), 1.0)

    score = compute_construction_score(
        tool_sc, doc_sc, norm_sc, dir_sc, course_sc,
        obj_sc, sal_sc, fresh_sc, behav_sc,
        semantic_boost=sem_norm,
    )

    # Count matched tools for explanation
    matched_tool_count = 0
    total_tool_count = len(v.required_tools or [])
    for req in (v.required_tools or []):
        slug = req.get("tool_slug", "")
        if user_tools.get(slug, 0) >= req.get("min_level", 1):
            matched_tool_count += 1

    expl = _build_construction_explanation(
        tool_sc, doc_sc, norm_sc, dir_sc, course_sc, obj_sc,
        v, matched_tool_count, total_tool_count,
    )
    return (v, score, expl)
