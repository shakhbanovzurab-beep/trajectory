"""Helpers for employer vacancy import and candidate recommendations."""

import csv
import io
import logging

import defusedxml.ElementTree as ET
from pydantic import BaseModel

from app.models.user import User
from app.models.vacancy import Vacancy
from app.schemas.employer import CandidatePreviewSchema

logger = logging.getLogger(__name__)

IMPORT_FIELD_MAP = {
    "title": ["title", "название", "вакансия", "позиция", "position", "job_title"],
    "company": ["company", "компания", "работодатель", "employer"],
    "salary_from": ["salary_from", "зарплата_от", "зп_от", "min_salary"],
    "salary_to": ["salary_to", "зарплата_до", "зп_до", "max_salary"],
    "experience": ["experience", "опыт", "experience_level"],
    "key_skills": ["key_skills", "навыки", "skills", "скиллы"],
    "description": ["description", "описание", "desc"],
    "area": ["area", "город", "city", "location", "регион"],
    "direction": ["direction", "направление", "category"],
}


def _normalize_field(name: str) -> str | None:
    name_lower = name.strip().lower()
    for canonical, aliases in IMPORT_FIELD_MAP.items():
        if name_lower in aliases:
            return canonical
    return None


def _parse_row(row: dict[str, str]) -> dict | None:
    mapped: dict = {}
    for raw_key, value in row.items():
        canonical = _normalize_field(raw_key)
        if canonical and value:
            mapped[canonical] = value.strip()

    if not mapped.get("title"):
        return None

    skills_raw = mapped.get("key_skills", "")
    skills = [s.strip() for s in skills_raw.split(",") if s.strip()] if skills_raw else []

    salary_from = None
    salary_to = None
    try:
        salary_from = int(mapped["salary_from"]) if mapped.get("salary_from") else None
    except (ValueError, TypeError):
        pass
    try:
        salary_to = int(mapped["salary_to"]) if mapped.get("salary_to") else None
    except (ValueError, TypeError):
        pass

    return {
        "title": mapped["title"],
        "company": mapped.get("company", ""),
        "salary_from": salary_from,
        "salary_to": salary_to,
        "experience": mapped.get("experience", "noExperience"),
        "key_skills": skills,
        "description": mapped.get("description"),
        "area": mapped.get("area", ""),
        "direction": mapped.get("direction", "Other"),
    }


def parse_csv(content: bytes) -> list[dict]:
    text = content.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    rows = []
    for row in reader:
        parsed = _parse_row(row)
        if parsed:
            rows.append(parsed)
    return rows


def parse_xlsx(content: bytes) -> list[dict]:
    import openpyxl

    wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True)
    ws = wb.active
    if not ws:
        return []
    rows_iter = ws.iter_rows(values_only=True)
    headers = [str(h or "").strip() for h in next(rows_iter, [])]
    rows = []
    for row_values in rows_iter:
        row_dict = {headers[i]: str(v or "") for i, v in enumerate(row_values) if i < len(headers)}
        parsed = _parse_row(row_dict)
        if parsed:
            rows.append(parsed)
    wb.close()
    return rows


def parse_xml(content: bytes) -> list[dict]:
    root = ET.fromstring(content)
    rows = []
    for vacancy_el in root:
        row_dict = {}
        for child in vacancy_el:
            row_dict[child.tag] = (child.text or "").strip()
        parsed = _parse_row(row_dict)
        if parsed:
            rows.append(parsed)
    return rows


# ── Candidate Recommendations (pgvector + multi-signal scoring) ─


class CandidateRecommendation(BaseModel):
    candidate: CandidatePreviewSchema
    match_score: int
    explanation: str


async def vector_search_candidates(
    db, vacancy: Vacancy, pool_size: int = 50,
) -> list[tuple[User, float]]:
    """Find closest candidates by embedding similarity to vacancy."""
    from sqlalchemy import select as sa_select
    from app.services.embedding_service import embed_vacancy

    query_vec = list(vacancy.embedding) if vacancy.embedding else embed_vacancy(vacancy)

    result = await db.execute(
        sa_select(User, User.embedding.cosine_distance(query_vec).label("dist"))
        .where(
            User.is_employer.is_(False),
            User.is_admin.is_(False),
            User.embedding.isnot(None),
        )
        .order_by("dist")
        .limit(pool_size)
    )
    return [(row[0], row[1]) for row in result.all()]


def _candidate_skill_overlap(vacancy: Vacancy, c: User):
    """Return (matched skills, ratio) for candidate vs vacancy."""
    vac_skills = vacancy.key_skills or []
    if not vac_skills:
        return [], 0.0
    onb = c.onboarding or {}
    c_skills = onb.get("skills", [])
    c_set = {s.lower() for s in c_skills} if isinstance(c_skills, list) else set()
    resume_lower = (c.resume_text or "").lower()
    matched = [s for s in vac_skills if s.lower() in c_set or s.lower() in resume_lower]
    return matched, len(matched) / len(vac_skills)


def _candidate_direction_match(vacancy: Vacancy, c: User) -> bool:
    onb = c.onboarding or {}
    c_dir = (onb.get("desired_direction") or "").lower()
    return bool(c_dir and c_dir in (vacancy.direction or "").lower())


def score_candidate(vacancy: Vacancy, c: User, cosine_dist: float) -> tuple[int, str]:
    """Composite score + explanation for one candidate."""
    matched_skills, skill_ratio = _candidate_skill_overlap(vacancy, c)
    dir_ok = _candidate_direction_match(vacancy, c)

    semantic = max(0.0, 1.0 - cosine_dist)
    sem_norm = min(max((semantic - 0.75) / 0.20, 0.0), 1.0)

    raw = (
        sem_norm * 0.35
        + skill_ratio * 0.35
        + (1.0 if dir_ok else 0.0) * 0.15
        + 0.5 * 0.15  # neutral for unknown exp/salary
    )
    score = min(int(raw * 100), 99)

    # Build explanation
    reasons = []
    if matched_skills:
        reasons.append(f"владеет {', '.join(matched_skills[:4])}")
    if dir_ok:
        reasons.append(f"направление совпадает ({vacancy.direction})")
    onb = c.onboarding or {}
    if onb.get("experience_level"):
        reasons.append(f"опыт: {onb['experience_level']}")
    if not reasons:
        reasons.append("профиль семантически близок к вакансии")

    first = reasons[0][0].upper() + reasons[0][1:]
    rest = reasons[1:]
    expl = first + (", " + ", ".join(rest) if rest else "")
    return score, expl


def to_recommendation(item: dict) -> CandidateRecommendation:
    c = item["candidate"]
    onb = c.onboarding or {}
    skills = onb.get("skills", [])
    goals = onb.get("goals", [])
    return CandidateRecommendation(
        candidate=CandidatePreviewSchema(
            id=c.id, name=c.name, job_title=c.job_title, location=c.location,
            skills=skills if isinstance(skills, list) else [],
            experience_level=onb.get("experience_level"),
            has_resume=bool(c.resume_s3_key or c.resume_data),
            desired_direction=onb.get("desired_direction"),
            salary_expectation=onb.get("salary_expectation"),
            goals=goals if isinstance(goals, list) else [],
        ),
        match_score=item["match_score"],
        explanation=item["explanation"],
    )

def generate_vacancy_tips(vacancy: Vacancy) -> list[dict]:
    """Rule-based tips for vacancy improvement."""
    tips = []
    if not vacancy.salary_from and not vacancy.salary_to:
        tips.append({
            "category": "salary", "priority": "high",
            "message": "Укажите зарплатную вилку — вакансии с зарплатой получают в 3x больше откликов",
        })
    desc = vacancy.description or ""
    desc_plain = desc.replace("<", " ").replace(">", " ")
    if len(desc_plain) < 200:
        tips.append({
            "category": "description", "priority": "high",
            "message": "Описание слишком короткое — добавьте обязанности, требования и условия",
        })
    if not vacancy.key_skills or len(vacancy.key_skills) < 3:
        tips.append({
            "category": "skills", "priority": "medium",
            "message": "Добавьте минимум 3-5 ключевых навыков для лучшего матчинга с кандидатами",
        })
    if vacancy.direction == "Other":
        tips.append({
            "category": "direction", "priority": "medium",
            "message": "Укажите конкретное направление вместо 'Other' для целевой аудитории",
        })
    desc_lower = desc.lower()
    if "обязанности" not in desc_lower and "responsibilities" not in desc_lower:
        tips.append({
            "category": "structure", "priority": "medium",
            "message": "Добавьте раздел 'Обязанности' — кандидаты хотят понимать задачи",
        })
    if not tips:
        tips.append({
            "category": "ok", "priority": "low",
            "message": "Вакансия хорошо оформлена — все основные поля заполнены",
        })
    return tips
