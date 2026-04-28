"""Admin AI Analyst — DeepSeek-powered analytics chat via SSE."""

import json
import logging
from collections.abc import AsyncGenerator

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models.user import User
from app.schemas.metrics import AiChatRequest, AiChatMessage
from app.services.auth_service import get_admin_user
from app.services.metrics_snapshot_service import get_metrics_snapshot

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin/ai-analyst", tags=["admin-ai-analyst"])

_MAX_HISTORY = 12
_SSE_HEADERS = {
    "Cache-Control": "no-cache",
    "X-Accel-Buffering": "no",
}

_SYSTEM_BASE = (
    "Ты — эксперт-аналитик SaaS-платформы Trajectory, маркетплейса вакансий "
    "в сфере Data Science. Ты имеешь полный доступ к метрикам платформы. "
    "Твои задачи: анализировать данные, выявлять паттерны, давать конкретные "
    "рекомендации по росту, снижению churn, улучшению retention и увеличению MRR.\n\n"
    "Правила ответов:\n"
    "1) Отвечай структурированно на русском языке.\n"
    "2) Ссылайся на конкретные числа из метрик.\n"
    "3) Давай actionable рекомендации с приоритетами (P0/P1/P2).\n"
    "4) Используй markdown — заголовки, списки, таблицы.\n"
    "5) Если данных недостаточно, скажи об этом явно.\n\n"
)


def _build_system_prompt(snapshot: dict) -> str:
    metrics_json = json.dumps(snapshot, ensure_ascii=False, indent=2)
    return (
        _SYSTEM_BASE
        + "ТЕКУЩИЙ СНИМОК МЕТРИК:\n```json\n"
        + metrics_json
        + "\n```"
    )


def _build_messages(
    system: str,
    message: str,
    history: list[AiChatMessage],
) -> list[dict]:
    msgs: list[dict] = [{"role": "system", "content": system}]
    for item in history[-_MAX_HISTORY:]:
        if item.role in ("user", "assistant"):
            msgs.append({"role": item.role, "content": item.content})
    msgs.append({"role": "user", "content": message})
    return msgs


async def _stream_analyst(messages: list[dict]) -> AsyncGenerator[str, None]:
    """Yield SSE-formatted chunks from DeepSeek streaming response."""
    from openai import AsyncOpenAI

    client = AsyncOpenAI(
        api_key=settings.deepseek_api_key,
        base_url=settings.deepseek_base_url,
    )
    try:
        stream = await client.chat.completions.create(
            model="deepseek-reasoner",
            messages=messages,
            stream=True,
            max_tokens=4000,
        )
        async for chunk in stream:
            delta = chunk.choices[0].delta.content if chunk.choices else None
            if delta:
                payload = json.dumps({"text": delta}, ensure_ascii=False)
                yield f"data: {payload}\n\n"
    except Exception:
        logger.exception("AI analyst DeepSeek stream failed")
        yield f"data: {json.dumps({'text': '[Ошибка получения ответа]'})}\n\n"
    yield "data: [DONE]\n\n"


@router.post("/chat")
async def ai_analyst_chat(
    req: AiChatRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    """Stream an AI analyst response with full metrics context."""
    snapshot = await get_metrics_snapshot(db, req.context_period)
    system = _build_system_prompt(snapshot)
    messages = _build_messages(system, req.message, req.history)
    return StreamingResponse(
        _stream_analyst(messages),
        media_type="text/event-stream",
        headers=_SSE_HEADERS,
    )
