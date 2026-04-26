"""Rule-based матчинг V0: студент ↔ вакансия.

Алгоритм:
- skills: Jaccard по тегам навыков; если у вакансии нет required_skills,
  компонент = 0 (не вытягиваем score за счёт пустого требования).
- course: 1.0 если course_filter пуст или student.course входит в фильтр; 0 иначе.
- direction: 1.0 если direction студента встречается в title/description/tasks
  вакансии (case-insensitive substring); 0 иначе.

Финальный score = Σ(weight_i × component_i) ∈ [0, 1].

Веса по умолчанию заданы в `_DEFAULT_WEIGHTS`. В будущей фазе админ
сможет настраивать их через настройки матчинга. Для V0 — константы.

Безопасность: рекомендации фильтруются по тем же правилам видимости,
что и обычный feed (`vacancy_service.list_for_student`), поэтому
кросс-тенант не утечёт.
"""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.student_profile import StudentProfile
from app.models.user import User
from app.models.vacancy import Vacancy
from app.services import vacancy_service

_DEFAULT_WEIGHTS = {"skills": 0.5, "course": 0.3, "direction": 0.2}


@dataclass(frozen=True)
class ScoreComponents:
    skills: float
    course: float
    direction: float


@dataclass(frozen=True)
class Recommendation:
    vacancy: Vacancy
    score: float
    components: ScoreComponents


def _normalize_skill(skill: str) -> str:
    return skill.strip().lower()


def _skills_jaccard(student: list[str], vacancy: list[str]) -> float:
    if not vacancy:
        return 0.0
    s = {_normalize_skill(x) for x in student if x.strip()}
    v = {_normalize_skill(x) for x in vacancy if x.strip()}
    if not s or not v:
        return 0.0
    intersection = len(s & v)
    union = len(s | v)
    return intersection / union if union else 0.0


def _course_match(student_course: int | None, course_filter: list[int]) -> float:
    if not course_filter:
        return 1.0
    if student_course is None:
        return 0.0
    return 1.0 if student_course in course_filter else 0.0


def _direction_match(direction: str, vacancy: Vacancy) -> float:
    needle = direction.strip().lower()
    if not needle:
        return 0.0
    haystack = " ".join([vacancy.title, vacancy.description, vacancy.tasks]).lower()
    return 1.0 if needle in haystack else 0.0


def _score(student: StudentProfile | None, vacancy: Vacancy) -> ScoreComponents:
    skills_value = 0.0
    course_value = 0.0
    direction_value = 0.0
    if student is not None:
        skills_value = _skills_jaccard(
            [str(s) for s in student.skills], vacancy.required_skills
        )
        course_value = _course_match(student.course, vacancy.course_filter)
        direction_value = _direction_match(student.direction, vacancy)
    return ScoreComponents(skills=skills_value, course=course_value, direction=direction_value)


def total(components: ScoreComponents) -> float:
    return (
        _DEFAULT_WEIGHTS["skills"] * components.skills
        + _DEFAULT_WEIGHTS["course"] * components.course
        + _DEFAULT_WEIGHTS["direction"] * components.direction
    )


_RECOMMEND_CANDIDATE_POOL = 100


async def recommend_for_student(
    session: AsyncSession, user: User, limit: int = 10
) -> list[Recommendation]:
    """Топ-N вакансий из видимого студенту feed-а, отсортированных по score.

    Чтобы не сортировать всю таблицу в Python, БД даёт пул свежих кандидатов
    (`_RECOMMEND_CANDIDATE_POOL`), а ранжирование уже идёт по этому пулу.
    """
    vacancies = await vacancy_service.list_for_student(
        session, user, limit=_RECOMMEND_CANDIDATE_POOL
    )
    profile_result = await session.execute(
        select(StudentProfile).where(StudentProfile.user_id == user.id)
    )
    profile = profile_result.scalar_one_or_none()
    scored: list[Recommendation] = []
    for vacancy in vacancies:
        components = _score(profile, vacancy)
        scored.append(
            Recommendation(vacancy=vacancy, score=total(components), components=components)
        )
    scored.sort(key=lambda r: (r.score, r.vacancy.id), reverse=True)
    return scored[:limit]
