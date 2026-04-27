"""Batch summarization EN→RU for vacancy content using DeepSeek."""

import json
import logging

from openai import AsyncOpenAI

from app.config import settings
from app.services import token_tracking_service as _tok

logger = logging.getLogger(__name__)

_client = AsyncOpenAI(
    api_key=settings.deepseek_api_key,
    base_url=settings.deepseek_base_url,
)

_SYSTEM_PROMPT = (
    "Ты — эксперт по IT/Data Science вакансиям. "
    "Твоя задача — кратко и структурированно описать вакансию на русском языке. "
    "Технические термины (Python, TensorFlow, SQL и т.д.) оставляй на английском. "
    "Название вакансии переведи естественно для российского рынка. "
    "Описание должно быть лаконичным (3–5 пунктов): обязанности, требования, условия. "
    "Используй маркированный список. Не добавляй ничего от себя — только факты из оригинала. "
    "Возвращай ТОЛЬКО валидный JSON — без markdown, без комментариев."
)

_USER_TMPL = (
    "Суммаризируй следующие вакансии на русском языке.\n"
    "Входной JSON-массив:\n{input_json}\n\n"
    "Верни JSON-массив объектов той же длины и порядка. "
    'Каждый объект должен содержать ровно два ключа: "title" (переведённое название) '
    'и "description" (краткое структурированное описание на русском, '
    "используй HTML-теги <ul><li> для списков)."
)

_MAX_DESC_CHARS = 3000  # Truncate descriptions to save tokens


async def translate_vacancies(
    items: list[dict[str, str]],
) -> list[dict[str, str]]:
    """Summarize a list of {"title": ..., "description": ...} from EN to RU.

    Returns list in same order. Falls back to originals on any failure.
    """
    if not items:
        return []
    if not settings.deepseek_api_key:
        logger.warning("No DeepSeek API key — skipping translation")
        return items

    truncated = [
        {"title": it["title"], "description": it["description"][:_MAX_DESC_CHARS]}
        for it in items
    ]

    try:
        resp = await _client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": _USER_TMPL.format(
                    input_json=json.dumps(truncated, ensure_ascii=False),
                )},
            ],
            temperature=0.15,
            max_tokens=8000,
        )
        if resp.usage:
            await _tok.record("deepseek-chat", "translation",
                              resp.usage.prompt_tokens, resp.usage.completion_tokens)
        content = (resp.choices[0].message.content or "").strip()
        # Strip markdown code fence if present
        if content.startswith("```"):
            content = content.split("\n", 1)[1].rsplit("```", 1)[0].strip()
        result = json.loads(content)
        if isinstance(result, list) and len(result) == len(items):
            return result
        logger.warning("Translation returned %d items, expected %d", len(result), len(items))
    except Exception as exc:
        logger.error("Translation batch failed: %s", exc)

    # Fallback: return originals
    return [{"title": it["title"], "description": it["description"]} for it in items]


async def translate_in_batches(
    items: list[dict[str, str]], batch_size: int = 8,
) -> list[dict[str, str]]:
    """Summarize items in batches to stay within token limits."""
    results: list[dict[str, str]] = []
    for i in range(0, len(items), batch_size):
        batch = items[i: i + batch_size]
        translated = await translate_vacancies(batch)
        results.extend(translated)
    return results
