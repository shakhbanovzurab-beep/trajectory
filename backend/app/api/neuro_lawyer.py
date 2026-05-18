"""Neuro-Lawyer: virtual AI assistant specializing in Russian labor law."""

import json
import logging
import os
from collections.abc import AsyncGenerator

from fastapi import APIRouter, Depends, Request, UploadFile, File, Form
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.config import settings
from app.models.user import User
from app.services.auth_service import get_current_user
from app.utils.rate_limit import limiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/neuro-lawyer", tags=["neuro-lawyer"])

_NORMACT_PATH = os.path.join(os.path.dirname(__file__), "..", "..", "normact", "normact.md")


def _load_normact() -> str:
    """Load normative acts list from normact.md."""
    try:
        with open(_NORMACT_PATH, encoding="utf-8") as f:
            return f.read()
    except OSError:
        logger.warning("normact.md not found at %s", _NORMACT_PATH)
        return ""


_NORMACT_CONTENT = _load_normact()

_SYSTEM_PROMPT = (
    "Ты — Нейроюрист, виртуальный помощник по трудовому праву для строительной отрасли. "
    "Специализируешься на применении Трудового кодекса РФ в строительстве, проектировании "
    "и архитектуре: оформление студентов на производственную практику и стажировку "
    "(ученические и срочные трудовые договоры, договоры о практике), охрана труда на "
    "строительных объектах (работа на высоте, СОУТ, СИЗ, инструктажи, медосмотры), "
    "особенности труда несовершеннолетних и молодых специалистов, вахтовый метод, "
    "производственный травматизм, трудовые споры, увольнения, отпуска, больничные листы. "
    "Твоя аудитория — студенты строительных, архитектурных и градостроительных направлений, "
    "проходящие практику или стажировку, и строительные компании-работодатели. "
    "Правила работы: "
    "1) Отвечай структурированно, со ссылками на конкретные статьи ТК РФ и нормативные акты. "
    "2) Используй понятный язык без излишнего юридического жаргона. "
    "3) Если ситуация неоднозначна, объясни возможные варианты трактовки. "
    "4) Предупреждай, когда вопрос требует очной консультации с практикующим юристом. "
    "5) Не давай советов по уклонению от закона. "
    "6) Особое внимание уделяй охране труда на стройплощадке и корректному оформлению "
    "практики/стажировки — это главные правовые риски для студентов и работодателей. "
    "7) При ответе ОБЯЗАТЕЛЬНО опирайся на нормативные акты из списка ниже — "
    "указывай полное название акта и номер статьи/пункта.\n\n"
    "СПИСОК НОРМАТИВНЫХ АКТОВ:\n"
    + _NORMACT_CONTENT
)

_MAX_HISTORY = 10


class HistoryItem(BaseModel):
    role: str
    content: str


class LawyerChatRequest(BaseModel):
    message: str
    history: list[HistoryItem] = []


def _build_messages(message: str, history: list[HistoryItem]) -> list[dict]:
    """Build message list: system prompt + last N history items + new message."""
    msgs: list[dict] = [{"role": "system", "content": _SYSTEM_PROMPT}]
    for item in history[-_MAX_HISTORY:]:
        if item.role in ("user", "assistant"):
            msgs.append({"role": item.role, "content": item.content})
    msgs.append({"role": "user", "content": message})
    return msgs


async def _stream_deepseek(messages: list[dict]) -> AsyncGenerator[str, None]:
    """Yield SSE-formatted text chunks from DeepSeek streaming response."""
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
        logger.exception("Neuro-lawyer DeepSeek stream failed")
        yield f"data: {json.dumps({'text': '[Ошибка получения ответа]'})}\n\n"
    yield "data: [DONE]\n\n"


_MAX_FILE_BYTES = 5 * 1024 * 1024  # 5 MB
_SUPPORTED_MIME = {
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
}


def _extract_pdf(data: bytes) -> str:
    """Extract text from PDF bytes via pdfplumber."""
    import io
    import pdfplumber

    pages: list[str] = []
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for page in pdf.pages[:30]:
            text = page.extract_text() or ""
            if text.strip():
                pages.append(text)
    return "\n\n".join(pages)


def _extract_docx(data: bytes) -> str:
    """Extract text from DOCX bytes via python-docx."""
    import io
    import docx

    doc = docx.Document(io.BytesIO(data))
    return "\n".join(p.text for p in doc.paragraphs if p.text.strip())


def _extract_text(content_type: str, data: bytes) -> str:
    """Dispatch text extraction by MIME type."""
    if content_type == "application/pdf":
        return _extract_pdf(data)
    if content_type in (
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ):
        return _extract_docx(data)
    return data.decode("utf-8", errors="replace")


@router.post("/chat")
@limiter.limit("10/minute")
async def lawyer_chat(
    request: Request,
    req: LawyerChatRequest,
    user: User = Depends(get_current_user),
):
    """Stream a neuro-lawyer response via SSE."""
    messages = _build_messages(req.message, req.history)
    return StreamingResponse(
        _stream_deepseek(messages),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/chat-with-file")
@limiter.limit("5/minute")
async def lawyer_chat_with_file(
    request: Request,
    message: str = Form(""),
    history: str = Form("[]"),
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
):
    """Stream a neuro-lawyer response that includes uploaded file context."""
    raw = await file.read(_MAX_FILE_BYTES)
    content_type = file.content_type or "text/plain"
    if content_type not in _SUPPORTED_MIME:
        content_type = "text/plain"
    try:
        file_text = _extract_text(content_type, raw)
    except Exception:
        logger.exception("File extraction failed for %s", file.filename)
        file_text = "(не удалось извлечь текст из файла)"

    combined = (
        f"[Файл: {file.filename}]\n{file_text[:8000]}\n\n"
        f"Вопрос пользователя: {message}"
        if message.strip()
        else f"[Файл: {file.filename}]\n{file_text[:8000]}"
    )

    try:
        history_items = [HistoryItem(**h) for h in json.loads(history)]
    except Exception:
        history_items = []

    messages = _build_messages(combined, history_items)
    return StreamingResponse(
        _stream_deepseek(messages),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
