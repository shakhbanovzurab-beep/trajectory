"""Ingest vacancies from Telegram channel posts.

Flow: channel post → dedupe → LLM extract → direction classify → embed →
store Vacancy(moderation_status='pending', source='telegram').
"""
from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, timedelta
from typing import Any

from openai import AsyncOpenAI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import async_session
from app.models.telegram_ingest import TelegramIngest
from app.models.vacancy import Vacancy
from app.services import token_tracking_service as _tok
from app.services.direction_classifier import classify_direction_ai
from app.services.embedding_service import embed_vacancy

logger = logging.getLogger(__name__)

_VALID_EXPERIENCE = {"noExperience", "between1And3", "between3And6", "moreThan6"}
_VALID_CURRENCIES = {"RUB", "USD", "EUR", "KZT", "BYN"}
_MAX_TEXT_LEN = 5000

_EXTRACTION_SYSTEM = (
    "Ты извлекаешь структурированные данные из постов с вакансиями в Telegram. "
    "Отвечай строго JSON-объектом без комментариев."
)

_EXTRACTION_USER = """Извлеки поля из поста. Верни JSON:
{{
  "title": "краткое название вакансии (не более 120 символов)",
  "company": "название компании или пусто",
  "salary_from": число в рублях в месяц или null,
  "salary_to": число в рублях в месяц или null,
  "salary_currency": "RUB"|"USD"|"EUR" или null,
  "area": "город/регион" или пусто,
  "key_skills": ["навык1", "навык2", ...],
  "experience": "noExperience"|"between1And3"|"between3And6"|"moreThan6",
  "contact": "@username или email или пусто",
  "remote": true|false
}}

Пост:
{text}"""


def _get_deepseek() -> AsyncOpenAI:
    return AsyncOpenAI(
        api_key=settings.deepseek_api_key,
        base_url=settings.deepseek_base_url,
    )


def _extract_post_text(message: dict[str, Any]) -> str:
    """Return plain text from a Telegram message (text or caption)."""
    text = message.get("text") or message.get("caption") or ""
    return text.strip()[:_MAX_TEXT_LEN]


def _extract_forward_from(message: dict[str, Any]) -> str | None:
    fwd = message.get("forward_origin") or {}
    if fwd.get("type") == "user":
        user = fwd.get("sender_user") or {}
        return user.get("username") or user.get("first_name")
    if fwd.get("type") in ("channel", "chat"):
        chat = fwd.get("chat") or {}
        return chat.get("username") or chat.get("title")
    if fwd.get("type") == "hidden_user":
        return fwd.get("sender_user_name")
    return None


def _sanitize_experience(value: Any) -> str:
    return value if value in _VALID_EXPERIENCE else "noExperience"


def _sanitize_currency(value: Any) -> str | None:
    if not value:
        return None
    up = str(value).upper()
    return up if up in _VALID_CURRENCIES else None


def _sanitize_skills(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    out: list[str] = []
    for item in value[:30]:
        if isinstance(item, str):
            clean = item.strip()[:80]
            if clean:
                out.append(clean)
    return out


def _sanitize_int(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return int(value) if 0 < value < 100_000_000 else None
    return None


def _normalize_extracted(data: dict[str, Any]) -> dict[str, Any]:
    """Clamp LLM output to the expected shape/types."""
    title_raw = str(data.get("title") or "").strip()
    return {
        "title": title_raw[:120] or "Вакансия из Telegram",
        "company": str(data.get("company") or "").strip()[:120],
        "salary_from": _sanitize_int(data.get("salary_from")),
        "salary_to": _sanitize_int(data.get("salary_to")),
        "salary_currency": _sanitize_currency(data.get("salary_currency")),
        "area": str(data.get("area") or "").strip()[:80],
        "key_skills": _sanitize_skills(data.get("key_skills")),
        "experience": _sanitize_experience(data.get("experience")),
        "contact": str(data.get("contact") or "").strip()[:200],
        "remote": bool(data.get("remote")),
    }


async def _extract_vacancy_fields(text: str) -> dict[str, Any]:
    """Ask DeepSeek to extract structured fields; return normalized dict.

    Falls back to a minimal stub on any failure; caller always proceeds.
    """
    if not settings.deepseek_api_key:
        logger.warning("deepseek_api_key missing; telegram ingest uses stub")
        return _normalize_extracted({})
    try:
        client = _get_deepseek()
        response = await client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": _EXTRACTION_SYSTEM},
                {"role": "user", "content": _EXTRACTION_USER.format(text=text)},
            ],
            response_format={"type": "json_object"},
            max_tokens=600,
            temperature=0.0,
            timeout=20.0,
        )
        content = response.choices[0].message.content or "{}"
        usage = getattr(response, "usage", None)
        if usage is not None:
            await _tok.record(
                "deepseek-chat", "telegram_ingest",
                getattr(usage, "prompt_tokens", 0),
                getattr(usage, "completion_tokens", 0),
            )
        return _normalize_extracted(json.loads(content))
    except Exception:
        logger.exception("telegram ingest: LLM extraction failed")
        return _normalize_extracted({})


def _build_vacancy_url(chat_id: int, message_id: int) -> str:
    """Build a t.me link (c/ prefix for private channels)."""
    as_str = str(chat_id)
    stripped = as_str.removeprefix("-100") if as_str.startswith("-100") else as_str.lstrip("-")
    return f"https://t.me/c/{stripped}/{message_id}"


async def _already_ingested(db: AsyncSession, chat_id: int, message_id: int) -> bool:
    result = await db.execute(
        select(TelegramIngest.id).where(
            TelegramIngest.chat_id == chat_id,
            TelegramIngest.message_id == message_id,
        )
    )
    return result.scalar_one_or_none() is not None


def _build_description(text: str, contact: str, remote: bool) -> str:
    parts = [text]
    flags = []
    if remote:
        flags.append("Удалённо")
    if contact:
        flags.append(f"Контакт: {contact}")
    if flags:
        parts.append("\n---\n" + " · ".join(flags))
    return "".join(parts)


async def _create_vacancy(
    db: AsyncSession,
    extracted: dict[str, Any],
    raw_text: str,
    chat_id: int,
    message_id: int,
    published_at: datetime,
) -> Vacancy:
    description = _build_description(
        raw_text, extracted["contact"], extracted["remote"],
    )
    direction = await classify_direction_ai(
        extracted["title"], description, extracted["key_skills"],
    )
    ttl_days = max(1, settings.telegram_vacancy_ttl_days)
    vacancy = Vacancy(
        id=f"tg-{uuid.uuid4().hex[:16]}",
        title=extracted["title"],
        company=extracted["company"] or "—",
        source="telegram",
        salary_from=extracted["salary_from"],
        salary_to=extracted["salary_to"],
        salary_currency=extracted["salary_currency"],
        salary_period="month" if extracted["salary_from"] or extracted["salary_to"] else None,
        experience=extracted["experience"],
        key_skills=extracted["key_skills"],
        description=description,
        area=extracted["area"],
        published_at=published_at,
        url=_build_vacancy_url(chat_id, message_id),
        direction=direction,
        hr_contact_url=extracted["contact"] or None,
        archived=False,
        moderation_status="pending",
        expires_at=published_at + timedelta(days=ttl_days),
    )
    try:
        vacancy.embedding = embed_vacancy(vacancy)
    except Exception:
        logger.exception("telegram ingest: embedding failed; continuing without")
    db.add(vacancy)
    await db.flush()
    return vacancy


async def handle_channel_post(update: dict[str, Any]) -> None:
    """Entry point for the Telegram webhook. Swallows errors (fire-and-forget)."""
    message = update.get("channel_post") or update.get("edited_channel_post")
    if not isinstance(message, dict):
        return

    chat = message.get("chat") or {}
    chat_id = chat.get("id")
    message_id = message.get("message_id")
    if not isinstance(chat_id, int) or not isinstance(message_id, int):
        return

    allowed_chat = settings.telegram_vacancy_channel_id
    if not allowed_chat:
        logger.warning("telegram ingest: telegram_vacancy_channel_id not set; ignoring")
        return
    if chat_id != allowed_chat:
        logger.info("telegram ingest: ignoring post from chat %s", chat_id)
        return

    text = _extract_post_text(message)
    if not text:
        return

    published_at = datetime.utcfromtimestamp(message.get("date") or 0)
    if published_at.year < 2020:
        published_at = datetime.utcnow()

    async with async_session() as db:
        try:
            if await _already_ingested(db, chat_id, message_id):
                return
            extracted = await _extract_vacancy_fields(text)
            vacancy = await _create_vacancy(
                db, extracted, text, chat_id, message_id, published_at,
            )
            db.add(TelegramIngest(
                chat_id=chat_id,
                message_id=message_id,
                vacancy_id=vacancy.id,
                raw_text=text,
                forward_from=_extract_forward_from(message),
            ))
            await db.commit()
            logger.info(
                "telegram ingest: created vacancy %s from chat=%s msg=%s",
                vacancy.id, chat_id, message_id,
            )
        except Exception:
            await db.rollback()
            logger.exception("telegram ingest: handle_channel_post failed")
