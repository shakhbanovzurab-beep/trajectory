import json
import logging
import re

from openai import AsyncOpenAI

from app.config import settings
from app.services import token_tracking_service as _tok

logger = logging.getLogger(__name__)

_client = AsyncOpenAI(
    api_key=settings.deepseek_api_key,
    base_url=settings.deepseek_base_url,
)


def normalize_company(name: str) -> str:
    """Normalize company name for matching: lowercase, strip common suffixes."""
    s = name.strip().lower()
    # Remove common legal forms
    for suffix in ["ооо", "оао", "зао", "пао", "ао", "llc", "ltd", "inc", "gmbh", "corp"]:
        s = re.sub(rf"\b{suffix}\b\.?", "", s)
    s = re.sub(r'[«»"""\'()]+', "", s)
    return re.sub(r"\s+", " ", s).strip()


async def extract_companies_from_resume(resume_text: str) -> list[dict]:
    """Use AI to extract companies and job titles from resume text."""
    prompt = f"""Проанализируй резюме и извлеки все компании, в которых работал кандидат.
Верни JSON-массив объектов с полями:
- company: название компании (как указано в резюме)
- job_title: должность в этой компании

Если компаний нет или резюме пустое — верни пустой массив [].
Верни ТОЛЬКО JSON без пояснений.

Резюме:
{resume_text[:3000]}"""

    try:
        resp = await _client.chat.completions.create(
            model="deepseek-chat",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=1000,
        )
        if resp.usage:
            await _tok.record("deepseek-chat", "review", resp.usage.prompt_tokens, resp.usage.completion_tokens)
        text = resp.choices[0].message.content.strip()
        # Extract JSON from response
        match = re.search(r"\[.*\]", text, re.DOTALL)
        if match:
            return json.loads(match.group())
        return []
    except Exception as e:
        logger.error("Extract companies error: %s", e)
        return []


async def generate_survey_questions(company_name: str, job_title: str) -> list[str]:
    """Generate contextual survey questions for a specific company and role."""
    prompt = f"""Ты проводишь анонимный опрос сотрудника о его опыте работы в компании.

Компания: {company_name}
Должность: {job_title}

Сгенерируй 8-10 вопросов для анонимного отзыва о компании.
Вопросы должны быть разнообразными и охватывать:
- Рабочий процесс (встречи, продуктивное время, типичный день)
- Культура и атмосфера (коллектив, менеджмент, коммуникация)
- Развитие (карьерный рост, обучение, менторство)
- Компенсация (зарплата net в рублях — ответ числом, премия net в рублях — ответ числом, бенефиты)
- Баланс (work-life balance, переработки, гибкость)
- Плюсы и минусы (что нравится, что нет)

Формулируй вопросы живым, дружеским языком — не как анкету из HR-отдела.
Адаптируй вопросы к должности.
ВАЖНО: Вопросы про зарплату и премию формулируй так, чтобы ответ был числовым (например: "Сколько ты получаешь на руки в месяц (в рублях)?").

Верни ТОЛЬКО JSON-массив строк с вопросами, без пояснений."""

    try:
        resp = await _client.chat.completions.create(
            model="deepseek-chat",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.8,
            max_tokens=1500,
        )
        if resp.usage:
            await _tok.record("deepseek-chat", "review", resp.usage.prompt_tokens, resp.usage.completion_tokens)
        text = resp.choices[0].message.content.strip()
        match = re.search(r"\[.*\]", text, re.DOTALL)
        if match:
            return json.loads(match.group())
        return []
    except Exception as e:
        logger.error("Generate questions error: %s", e)
        return []


async def validate_answers(
    company_name: str,
    job_title: str,
    qa_pairs: list[dict],
) -> dict:
    """AI validates answers and extracts structured metrics.
    Returns {quality_score, is_valid, per_question, metrics}
    """
    qa_text = "\n".join(f"Вопрос: {qa['question']}\nОтвет: {qa['answer']}\n" for qa in qa_pairs)

    prompt = f"""Ты — модератор анонимных отзывов о компаниях. Оцени качество ответов И извлеки числовые метрики.

Компания: {company_name}
Должность: {job_title}

{qa_text}

Сделай ДВЕ вещи:

1) Оцени каждый ответ: информативность, адекватность, полнота, токсичность.

2) Извлеки из ответов числовые метрики (если упомянуты). Если метрика не упоминается — поставь null:
- salary: зарплата net в рублях/месяц (число)
- bonus: средняя премия net в рублях/месяц (число)
- meeting_hours: часов встреч в день (число)
- work_hours: часов продуктивной работы в день (число)
- satisfaction: общая удовлетворённость 1-10 (оцени по тону ответов)
- culture: оценка культуры/коллектива 1-10 (оцени по ответам)
- growth: возможности роста 1-10 (оцени по ответам)
- work_life_balance: баланс работа/жизнь 1-10 (оцени по ответам)

Верни ТОЛЬКО JSON (без markdown, без пояснений):
{{
  "quality_score": <0-100>,
  "is_valid": <true/false>,
  "per_question": [
    {{"score": <0-100>, "flag": "<ok|low_effort|suspicious|toxic>"}}
  ],
  "metrics": {{
    "salary": <число или null>,
    "bonus": <число или null>,
    "meeting_hours": <число или null>,
    "work_hours": <число или null>,
    "satisfaction": <1-10 или null>,
    "culture": <1-10 или null>,
    "growth": <1-10 или null>,
    "work_life_balance": <1-10 или null>
  }}
}}"""

    try:
        resp = await _client.chat.completions.create(
            model="deepseek-chat",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.2,
            max_tokens=1500,
        )
        if resp.usage:
            await _tok.record("deepseek-chat", "review", resp.usage.prompt_tokens, resp.usage.completion_tokens)
        text = resp.choices[0].message.content.strip()
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            result = json.loads(match.group())
            return {
                "quality_score": float(result.get("quality_score", 50)),
                "is_valid": bool(result.get("is_valid", True)),
                "per_question": result.get("per_question", []),
                "metrics": result.get("metrics", {}),
            }
        return _fallback_validation()
    except Exception as e:
        logger.error("Validate answers error: %s", e)
        return _fallback_validation()


def _fallback_validation() -> dict:
    return {
        "quality_score": 50,
        "is_valid": True,
        "per_question": [],
        "metrics": {},
    }


def _build_extra_context(entry: dict) -> list[str]:
    """Build context lines from structured data.json fields."""
    lines: list[str] = []
    field_map = {
        "salary_net": "Зарплата net",
        "bonus_net": "Премия net",
        "company_rating": "Рейтинг компании",
        "recommendation_likelihood": "Готовность рекомендовать",
        "location": "Локация",
        "work_format": "Формат работы",
        "office_days": "Дней в офисе",
        "experience_in_profession": "Стаж в профессии",
        "experience_in_company": "Стаж в компании",
        "technologies": "Технологии",
        "perks": "Плюшки",
    }
    for key, label in field_map.items():
        val = entry.get(key)
        if val:
            lines.append(f"- {label}: {val}")
    return lines if lines else ["- Нет дополнительных данных"]


def _build_import_prompt(entry: dict) -> str:
    """Build DeepSeek prompt for imported review validation."""
    company = entry.get("company", "")
    position = entry.get("position", "")
    qa_pairs = entry.get("qa", [])

    qa_text = "\n".join(
        f"Вопрос: {qa['question']}\nОтвет: {qa['answer']}\n"
        for qa in qa_pairs
    )
    extra_block = "\n".join(_build_extra_context(entry))

    return f"""Ты — модератор анонимных отзывов о компаниях. \
Оцени качество импортированного отзыва СПРАВЕДЛИВО и СТРОГО.

Компания: {company}
Должность: {position}

Структурированные данные:
{extra_block}

Ответы на вопросы:
{qa_text}

Оцени КАЖДЫЙ ответ по информативности, конкретности, \
полноте и полезности для других соискателей.

Критерии quality_score (0-100):
- 90-100: Развёрнутые, конкретные ответы с деталями, \
цифрами, примерами. Полезно для принятия решений.
- 70-89: Хорошие ответы, достаточно информативные, \
но не во всех вопросах есть детали.
- 50-69: Средние ответы, общие фразы, мало конкретики.
- 30-49: Слабые ответы — односложные, неинформативные.
- 0-29: Мусор, спам, неадекватные ответы.

Также извлеки метрики. Учитывай и структурированные \
данные выше, и ответы на вопросы:
- salary: зарплата net руб/мес (число или null)
- bonus: премия net руб/мес (число или null)
- meeting_hours: часов встреч в день (число или null)
- work_hours: часов продуктивной работы в день (число или null)
- satisfaction: удовлетворённость 1-10 (оцени по тону)
- culture: культура/коллектив 1-10 (оцени по ответам)
- growth: возможности роста 1-10 (оцени по ответам)
- work_life_balance: баланс 1-10 (оцени по ответам)

Верни ТОЛЬКО JSON:
{{
  "quality_score": <0-100>,
  "is_valid": <true/false>,
  "per_question": [
    {{"score": <0-100>, "flag": "<ok|low_effort|suspicious|toxic>"}}
  ],
  "metrics": {{
    "salary": <число или null>,
    "bonus": <число или null>,
    "meeting_hours": <число или null>,
    "work_hours": <число или null>,
    "satisfaction": <1-10 или null>,
    "culture": <1-10 или null>,
    "growth": <1-10 или null>,
    "work_life_balance": <1-10 или null>
  }}
}}"""


def _parse_ai_response(text: str) -> dict | None:
    """Extract and parse JSON from AI response text."""
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        return None
    result = json.loads(match.group())
    return {
        "quality_score": float(result.get("quality_score", 50)),
        "is_valid": bool(result.get("is_valid", True)),
        "per_question": result.get("per_question", []),
        "metrics": result.get("metrics", {}),
    }


async def validate_imported_review(entry: dict) -> dict:
    """Validate an imported review via DeepSeek AI."""
    prompt = _build_import_prompt(entry)
    try:
        resp = await _client.chat.completions.create(
            model="deepseek-chat",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.2,
            max_tokens=1500,
        )
        if resp.usage:
            await _tok.record("deepseek-chat", "review", resp.usage.prompt_tokens, resp.usage.completion_tokens)
        text = resp.choices[0].message.content.strip()
        parsed = _parse_ai_response(text)
        return parsed if parsed else _fallback_validation()
    except Exception as e:
        logger.error("Validate imported review error: %s", e)
        return _fallback_validation()
