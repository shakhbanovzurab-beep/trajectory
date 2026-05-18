import logging
from collections.abc import AsyncGenerator

from openai import AsyncOpenAI
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.vacancy import Vacancy
from app.models.user import User
from app.utils.sql import escape_like
from app.models.company_profile import CompanyProfile
from app.models.construction_student_profile import ConstructionStudentProfile
from app.services.cache_service import cache_get, cache_set
from app.services.construction_prompt_context import (
    CATALOGUE_CONTEXT,
    format_education,
    format_student_profile,
)
from app.services.direction_classifier_construction import VALID_DIRECTIONS_CONSTRUCTION

logger = logging.getLogger(__name__)

deepseek_client = AsyncOpenAI(
    api_key=settings.deepseek_api_key,
    base_url=settings.deepseek_base_url,
)

_MARKET_CACHE_TTL = 300


async def _get_market_context(db: AsyncSession) -> str:
    cached = await cache_get("employer_chat:market_context")
    if cached:
        return cached

    result = await db.execute(
        select(
            Vacancy.direction,
            func.count(),
            func.avg((Vacancy.salary_from + Vacancy.salary_to) / 2).filter(
                Vacancy.salary_from.isnot(None), Vacancy.salary_to.isnot(None)
            ),
        )
        .where(
            Vacancy.archived == False,
            Vacancy.direction.in_(VALID_DIRECTIONS_CONSTRUCTION),
        )
        .group_by(Vacancy.direction)
    )
    rows = result.fetchall()
    total_count = sum(r[1] for r in rows)
    all_avgs = [r[2] for r in rows if r[2]]
    avg_salary = int(sum(all_avgs) / len(all_avgs)) if all_avgs else 0
    dirs_str = ", ".join(f"{r[0]}: {r[1]}" for r in sorted(rows, key=lambda x: x[1], reverse=True))

    skills_q = await db.execute(
        select(Vacancy.key_skills)
        .where(
            Vacancy.archived == False,
            Vacancy.direction.in_(VALID_DIRECTIONS_CONSTRUCTION),
        )
        .order_by(Vacancy.published_at.desc())
        .limit(200)
    )
    all_skills: dict[str, int] = {}
    for row in skills_q.scalars().all():
        if row:
            for s in row:
                all_skills[s] = all_skills.get(s, 0) + 1
    top_skills = sorted(all_skills.items(), key=lambda x: x[1], reverse=True)[:20]
    skills_str = ", ".join(f"{s} ({c})" for s, c in top_skills)

    context = f"""Рынок строительных вакансий и стажировок (актуальные данные):
- Всего вакансий в базе: {total_count}
- Средняя зарплата: {avg_salary:,} руб.
- Направления: {dirs_str}
- Топ-20 востребованных навыков: {skills_str}"""

    await cache_set("employer_chat:market_context", context, _MARKET_CACHE_TTL)
    return context


async def _get_company_context(employer: User, db: AsyncSession) -> str:
    company = await db.execute(select(CompanyProfile).where(CompanyProfile.user_id == employer.id))
    cp = company.scalar_one_or_none()
    if not cp:
        return ""

    parts = [f"Компания: {cp.company_name}"]
    if cp.industry:
        parts.append(f"Отрасль: {cp.industry}")
    if cp.city:
        parts.append(f"Город: {cp.city}")
    if cp.employee_count:
        parts.append(f"Размер: {cp.employee_count}")
    if cp.description:
        parts.append(f"Описание: {cp.description[:500]}")
    return "\n".join(parts)


async def _get_employer_vacancies(employer: User, db: AsyncSession) -> str:
    result = await db.execute(
        select(Vacancy)
        .where(Vacancy.employer_id == employer.id, Vacancy.archived == False)
        .order_by(Vacancy.published_at.desc())
        .limit(20)
    )
    vacancies = result.scalars().all()
    if not vacancies:
        return "У вас пока нет активных вакансий."

    lines = []
    for v in vacancies:
        salary = ""
        if v.salary_from or v.salary_to:
            parts = []
            if v.salary_from:
                parts.append(f"от {v.salary_from:,}")
            if v.salary_to:
                parts.append(f"до {v.salary_to:,}")
            salary = " ".join(parts) + " руб."
        skills = ", ".join(v.key_skills[:5]) if v.key_skills else ""
        lines.append(f"- {v.title} ({v.area}) | {salary} | {skills}")
    return "Ваши активные вакансии:\n" + "\n".join(lines)


async def _build_candidate_context(candidate_id: str, db: AsyncSession) -> str:
    result = await db.execute(select(User).where(User.id == candidate_id))
    user = result.scalar_one_or_none()
    if not user:
        return ""

    parts = [f"Кандидат: {user.name}"]
    if user.job_title:
        parts.append(f"Должность/специализация: {user.job_title}")
    if user.location:
        parts.append(f"Город: {user.location}")

    base = "\n".join(parts)
    profile = await db.get(ConstructionStudentProfile, user.id)
    resume = f"\n\nРезюме кандидата:\n{user.resume_text[:3000]}" if user.resume_text else ""
    return base + format_education(user) + format_student_profile(profile) + resume


async def _search_candidates(db: AsyncSession, query: str, limit: int = 10) -> str:
    result = await db.execute(
        select(User)
        .where(
            User.is_employer == False,
            (User.name.ilike(f"%{escape_like(query)}%"))
            | (User.job_title.ilike(f"%{escape_like(query)}%"))
            | (User.resume_text.ilike(f"%{escape_like(query)}%")),
        )
        .limit(limit)
    )
    users = result.scalars().all()
    if not users:
        return ""

    lines = []
    for u in users:
        exp = ""
        if u.onboarding and u.onboarding.get("experience_level"):
            exp = u.onboarding["experience_level"]
        lines.append(f"- {u.name} | {u.job_title or 'Не указана'} | {u.location or ''} | Опыт: {exp}")
    return "Найденные кандидаты:\n" + "\n".join(lines)


async def _build_employer_messages(
    message: str,
    history: list[dict],
    employer: User,
    db: AsyncSession,
    candidate_id: str | None = None,
) -> list[dict]:
    market_context = await _get_market_context(db)
    company_context = await _get_company_context(employer, db)
    vacancies_context = await _get_employer_vacancies(employer, db)

    candidate_context = ""
    if candidate_id:
        candidate_context = await _build_candidate_context(candidate_id, db)
        if candidate_context:
            candidate_context = f"\n\n[Прикреплённый кандидат]\n{candidate_context}"

    # Auto-search candidates based on message keywords
    search_context = ""
    search_keywords = [w for w in message.split() if len(w) > 3]
    if search_keywords and not candidate_id:
        search_q = " ".join(search_keywords[:3])
        found = await _search_candidates(db, search_q, 5)
        if found:
            search_context = f"\n\n{found}"

    system_prompt = f"""Ты — AI-ассистент для работодателя на платформе «Траектория», которая связывает строительные и проектные компании со студентами строительных, архитектурных и градостроительных направлений. Твоя задача — помогать с поиском и оценкой кандидатов-студентов на производственную практику, стажировки и стартовые позиции, анализом резюме и портфолио, составлением описаний вакансий и стратегией работы со студентами.

{market_context}

{CATALOGUE_CONTEXT}

{company_context}

{vacancies_context}{candidate_context}{search_context}

Правила:
1. Отвечай на русском, если пользователь не просит иначе
2. При оценке кандидата — сопоставляй целевые роли, владение профильным ПО (по уровням), направление подготовки и курс с конкретными вакансиями работодателя
3. При анализе резюме и портфолио — выделяй сильные стороны, возможные риски (например, разрыв между курсом и требуемым опытом), рекомендации по вопросам для собеседования
4. Помогай составлять описания вакансий под роли строительной отрасли с реалистичными требованиями к студентам, ориентируясь на рыночные данные (зарплаты, навыки)
5. Давай конкретные, практические советы по подбору и оценке студентов-кандидатов
6. Если есть данные о прикреплённом кандидате — анализируй его профиль подробно: соответствие вакансиям, сильные/слабые стороны, рекомендуемые вопросы на собеседовании, прогноз по зарплатным ожиданиям
7. Форматируй ответы с помощью markdown. Используй таблицы для сравнений. Между разделами оставляй пустую строку
8. Если спрашивают о конкретном навыке или ПО — подкрепляй рыночными данными (сколько кандидатов, средняя зарплата)
9. Помогай формулировать приглашения студентам — профессионально и привлекательно, с учётом того, что это начало их карьеры
10. Предлагай стратегии работы со стажёрами: адаптация, наставничество, удержание после практики
11. Платформу называй просто «Траектория» или «платформа». Не используй притяжательные местоимения (ваша/наша/моя/твоя) ни к платформе, ни к её данным — платформа не принадлежит ни работодателю, ни кандидату"""

    messages = [{"role": "system", "content": system_prompt}]
    for h in history[-10:]:
        messages.append({"role": h.get("role", "user"), "content": h.get("content", "")})
    messages.append({"role": "user", "content": message})
    return messages


async def employer_chat_stream(
    message: str,
    history: list[dict],
    employer: User,
    db: AsyncSession,
    candidate_id: str | None = None,
) -> AsyncGenerator[str, None]:
    messages = await _build_employer_messages(message, history, employer, db, candidate_id)
    try:
        stream = await deepseek_client.chat.completions.create(
            model="deepseek-chat",
            messages=messages,
            temperature=0.7,
            max_tokens=2000,
            stream=True,
        )
        async for chunk in stream:
            delta = chunk.choices[0].delta
            if delta.content:
                yield delta.content
    except Exception as e:
        logger.error("Employer chat stream error: %s", e)
        yield "Извините, произошла ошибка при обработке вашего запроса. Попробуйте позже."
