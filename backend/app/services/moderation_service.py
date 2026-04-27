"""Content moderation service via DeepSeek AI with in-memory cache.

Flow:
1. Frontend calls POST /api/channels/check with debounced text while user types
2. Result is cached by text hash for 60 seconds
3. On actual send, moderate() checks cache first → instant if already checked
"""

import hashlib
import logging
import time
import httpx

from app.config import settings

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Cache: { text_hash: (is_safe: bool, timestamp: float) }
# ---------------------------------------------------------------------------
_cache: dict[str, tuple[bool, float]] = {}
_CACHE_TTL = 60.0  # seconds
_MAX_CACHE_SIZE = 5000


def _hash(text: str) -> str:
    return hashlib.md5(text.strip().lower().encode(), usedforsecurity=False).hexdigest()


def _cache_get(text: str) -> bool | None:
    key = _hash(text)
    entry = _cache.get(key)
    if entry is None:
        return None
    is_safe, ts = entry
    if time.time() - ts > _CACHE_TTL:
        del _cache[key]
        return None
    return is_safe


def _cache_set(text: str, is_safe: bool) -> None:
    if len(_cache) > _MAX_CACHE_SIZE:
        # Evict oldest 20%
        sorted_keys = sorted(_cache, key=lambda k: _cache[k][1])
        for k in sorted_keys[: _MAX_CACHE_SIZE // 5]:
            del _cache[k]
    _cache[_hash(text)] = (is_safe, time.time())


# ---------------------------------------------------------------------------
# DeepSeek AI check
# ---------------------------------------------------------------------------

_MODERATION_PROMPT = (
    "Ты — модератор чата профессиональной платформы для Data Science специалистов.\n\n"
    "Блокируй ТОЛЬКО если сообщение ЯВНО содержит:\n"
    "- Мат и нецензурную лексику (хуй, блять, пизда, ебать, сука и т.д.) на любом языке\n"
    "- Завуалированный мат (х*й, бл@ть, е_лан, blyat, suka, f*ck)\n"
    "- Прямые оскорбления и унижения конкретного человека\n"
    "- Порнографию, откровенный сексуальный контент\n"
    "- Прямые угрозы насилия (убью, зарежу)\n"
    "- Разжигание ненависти, расизм\n\n"
    "НЕ блокируй:\n"
    "- Обычные сообщения, вопросы, мнения, обсуждения\n"
    "- Жалобы, критику, негативные эмоции без мата\n"
    "- Профессиональный сленг (баг, фича, дебаг, дамп, деплой, хак, пайплайн)\n"
    "- Разговорную речь (блин, чёрт, фиг, офигеть, капец)\n"
    "- Цитаты, обсуждение проблем, просьбы о помощи\n\n"
    "Если сомневаешься — пропускай (OK). Блокируй только очевидные нарушения.\n\n"
    "Ответь РОВНО одним словом:\n"
    "OK — допустимо\n"
    "BLOCK — нарушает правила"
)

_AI_TIMEOUT = 8.0


async def ai_check(text: str) -> bool:
    """Return True if AI considers the message safe."""
    # Check cache first
    cached = _cache_get(text)
    if cached is not None:
        return cached

    if not settings.deepseek_api_key:
        return True

    try:
        async with httpx.AsyncClient(timeout=_AI_TIMEOUT) as client:
            resp = await client.post(
                f"{settings.deepseek_base_url}/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.deepseek_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": "deepseek-chat",
                    "messages": [
                        {"role": "system", "content": _MODERATION_PROMPT},
                        {"role": "user", "content": text},
                    ],
                    "max_tokens": 5,
                    "temperature": 0,
                },
            )
            resp.raise_for_status()
            answer = resp.json()["choices"][0]["message"]["content"].strip().upper()
            is_safe = "BLOCK" not in answer
            if not is_safe:
                logger.info("Moderation blocked: %s…", text[:60])
            _cache_set(text, is_safe)
            return is_safe
    except Exception as e:
        logger.warning("Moderation error (allowing): %s", e)
        return True


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


async def moderate(text: str | None) -> str | None:
    """Returns None if allowed, or a reason string if blocked."""
    if not text or not text.strip():
        return None
    safe = await ai_check(text)
    if not safe:
        return "moderation"
    return None
