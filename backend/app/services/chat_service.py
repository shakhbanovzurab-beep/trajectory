import logging
from collections.abc import AsyncGenerator

from openai import AsyncOpenAI
from sqlalchemy import select, func, cast, String
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.vacancy import Vacancy
from app.models.user import User
from app.models.construction_student_profile import ConstructionStudentProfile
from app.utils.sql import escape_like
from app.services.cache_service import cache_get, cache_set
from app.services.construction_prompt_context import (
    CATALOGUE_CONTEXT,
    format_education,
    format_student_profile,
)
from app.services.direction_classifier_construction import VALID_DIRECTIONS_CONSTRUCTION
from app.services import token_tracking_service as _tok

logger = logging.getLogger(__name__)

deepseek_client = AsyncOpenAI(
    api_key=settings.deepseek_api_key,
    base_url=settings.deepseek_base_url,
)

_MARKET_CACHE_TTL = 300


async def _get_market_context(db: AsyncSession) -> str:
    cached = await cache_get("chat:market_context")
    if cached:
        return cached

    # Combined query: count + avg salary per direction (1 query instead of 3)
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

    # Skills from recent 200 vacancies (not 500)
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
- Всего вакансий: {total_count}
- Средняя зарплата: {avg_salary:,} руб.
- Направления: {dirs_str}
- Топ-20 навыков: {skills_str}"""

    await cache_set("chat:market_context", context, _MARKET_CACHE_TTL)
    return context


async def _search_vacancies(db: AsyncSession, query: str, limit: int = 10) -> str:
    result = await db.execute(
        select(Vacancy)
        .where(
            Vacancy.archived == False,
            (Vacancy.title.ilike(f"%{escape_like(query)}%")) | (cast(Vacancy.key_skills, String).ilike(f"%{escape_like(query)}%")),
        )
        .order_by(Vacancy.published_at.desc())
        .limit(limit)
    )
    vacancies = result.scalars().all()
    if not vacancies:
        return "Вакансий по запросу не найдено."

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
        lines.append(f"- {v.title} @ {v.company} ({v.area}) | {salary} | {skills} | {v.url}")
    return "\n".join(lines)


def _format_user_info(user: User) -> str:
    info = f"Имя: {user.name}"
    if user.job_title:
        info += f", Должность: {user.job_title}"
    if user.location:
        info += f", Город: {user.location}"
    return info


_SYSTEM_PROMPT_TEMPLATE = """Ты — карьерный AI-ассистент для студентов строительных, архитектурных и градостроительных направлений. Твоя задача — помогать с поиском производственной практики, стажировок и стартовых позиций в строительстве, давать советы по карьере и развитию портфолио, писать сопроводительные письма, анализировать вакансии.

{market_context}

{catalogue_context}

Пользователь: {user_info}{education_info}{resume_info}{onboarding_info}{vacancy_context}

Правила:
1. Отвечай на русском, если пользователь не просит иначе
2. Используй актуальные данные о строительных вакансиях и стажировках из базы
3. Ориентируйся на роли строительной отрасли (BIM-моделлер/координатор, инженер-проектировщик, помощник ГИПа/ГАПа, инженер ПТО, сметчик, инженер строительного контроля, геодезист, визуализатор, архитектор) и профильное ПО (Revit, AutoCAD, Renga, Tekla, ArchiCAD, SCAD, Lira-SAPR, ГРАНД-Смета, Navisworks и др.)
4. Если просят сопроводительное письмо — пиши его профессионально, на основе резюме, направления подготовки и конкретной вакансии
5. Давай конкретные практические советы: какие навыки и инструменты подтянуть, как собрать портфолио проектов, как подготовиться к производственной практике
6. При упоминании навыков, ПО или ролей — подкрепляй данными о рынке
7. Форматируй ответы с помощью markdown для лучшей читаемости. Используй таблицы когда нужно сравнить данные — например, зарплаты, навыки, направления. Между разделами и параграфами оставляй пустую строку для читаемости. Используй заголовки (##, ###) для структурирования длинных ответов
8. Учитывай курс, направление подготовки, целевые роли и цели практики студента из онбординга. Если студент только определяется с направлением — помоги сравнить варианты
9. Если пользователь прикрепил вакансию (текст начинается с [Прикреплённая вакансия]) — анализируй её подробно: оцени соответствие профилю и направлению, укажи недостающие навыки и ПО, оцени условия относительно рынка, дай рекомендации
10. Платформу называй просто «Траектория» или «платформа». Не используй притяжательные местоимения (ваша/наша/моя/твоя) ни к платформе, ни к её данным"""


async def _build_messages(message: str, history: list[dict], user: User, db: AsyncSession) -> list[dict]:
    market_context = await _get_market_context(db)
    resume_info = f"\n\nРезюме пользователя:\n{user.resume_text[:2000]}" if user.resume_text else ""
    profile = await db.get(ConstructionStudentProfile, user.id)
    onboarding_info = format_student_profile(profile)

    vacancy_context = ""
    search_keywords = [w for w in message.split() if len(w) > 3]
    if search_keywords:
        found = await _search_vacancies(db, " ".join(search_keywords[:3]), 5)
        if "не найдено" not in found:
            vacancy_context = f"\n\nРелевантные вакансии по запросу:\n{found}"

    system_prompt = _SYSTEM_PROMPT_TEMPLATE.format(
        market_context=market_context, catalogue_context=CATALOGUE_CONTEXT,
        user_info=_format_user_info(user), education_info=format_education(user),
        resume_info=resume_info, onboarding_info=onboarding_info,
        vacancy_context=vacancy_context,
    )
    messages = [{"role": "system", "content": system_prompt}]
    for h in history[-10:]:
        messages.append({"role": h.get("role", "user"), "content": h.get("content", "")})
    messages.append({"role": "user", "content": message})
    return messages


async def chat_with_ai(message: str, history: list[dict], user: User, db: AsyncSession) -> str:
    messages = await _build_messages(message, history, user, db)
    try:
        response = await deepseek_client.chat.completions.create(
            model="deepseek-chat",
            messages=messages,
            temperature=0.7,
            max_tokens=2000,
        )
        u = response.usage
        if u:
            await _tok.record("deepseek-chat", "chat", u.prompt_tokens, u.completion_tokens)
        return response.choices[0].message.content.strip()
    except Exception as e:
        logger.error("Chat AI error: %s", e)
        return "Извините, произошла ошибка при обработке вашего запроса. Попробуйте позже."


async def chat_with_ai_stream(
    message: str, history: list[dict], user: User, db: AsyncSession
) -> AsyncGenerator[str, None]:
    messages = await _build_messages(message, history, user, db)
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
        logger.error("Chat AI stream error: %s", e)
        yield "Извините, произошла ошибка при обработке вашего запроса. Попробуйте позже."
