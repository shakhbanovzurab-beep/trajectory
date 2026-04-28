"""LMS-specific AI tutor: explains a highlighted passage in the context
of a course step. Wraps the existing DeepSeek proxy to keep one secret
pool for the whole app.
"""

from __future__ import annotations

import httpx
from fastapi import HTTPException

from app.config import settings


_SYSTEM_PROMPT = (
    "Ты — наставник Trajectory Learn. Студент учится по курсу и выделил "
    "фрагмент текста. Объясни понятие простым языком, приведи "
    "короткий пример на Python, если уместно. Используй Markdown. "
    "Максимум 400 слов. Отвечай на русском."
)

_MAX_FRAGMENT_CHARS = 4_000
_MAX_CONTEXT_CHARS = 6_000
_MAX_QUESTION_CHARS = 800


def _build_user_message(
    fragment: str, step_title: str | None,
    context: str | None, question: str | None,
) -> str:
    parts: list[str] = []
    if step_title:
        parts.append(f"Контекст: шаг курса «{step_title}»")
    parts.append(f"Выделенный фрагмент:\n> {fragment.strip()}")
    if context:
        parts.append(f"Окружающий контекст:\n{context.strip()}")
    if question:
        parts.append(f"Вопрос студента: {question.strip()}")
    else:
        parts.append("Объясни этот фрагмент.")
    return "\n\n".join(parts)


async def explain_fragment(
    fragment: str,
    step_title: str | None = None,
    context: str | None = None,
    question: str | None = None,
) -> str:
    """Return a Markdown explanation of the selected fragment."""
    if not settings.deepseek_api_key:
        raise HTTPException(status_code=503, detail="AI не настроен")
    clean_fragment = (fragment or "").strip()[:_MAX_FRAGMENT_CHARS]
    if not clean_fragment:
        raise HTTPException(status_code=400, detail="Пустой фрагмент")
    user_msg = _build_user_message(
        clean_fragment, step_title,
        (context or "").strip()[:_MAX_CONTEXT_CHARS] or None,
        (question or "").strip()[:_MAX_QUESTION_CHARS] or None,
    )
    payload = {
        "model": "deepseek-chat",
        "messages": [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": user_msg},
        ],
        "max_tokens": 1024,
        "temperature": 0.3,
    }
    headers = {
        "Authorization": f"Bearer {settings.deepseek_api_key}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{settings.deepseek_base_url}/chat/completions",
                json=payload, headers=headers,
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="AI сервис недоступен") from exc
    if resp.status_code == 402:
        raise HTTPException(
            status_code=503,
            detail="AI-баланс исчерпан. Пополните DeepSeek и попробуйте снова.",
        )
    if resp.status_code >= 400:
        raise HTTPException(status_code=502, detail="AI вернул ошибку")
    data = resp.json()
    return data["choices"][0]["message"]["content"].strip()
