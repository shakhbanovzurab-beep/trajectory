"""AI proxy endpoint for Copilot (meeting assistant).

Proxies chat completion requests to DeepSeek API so the frontend
doesn't need API keys.
"""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, Request
from openai import AsyncOpenAI

from app.config import settings
from app.models.user import User
from app.services.auth_service import get_current_user
from app.utils.rate_limit import limiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ai", tags=["ai"])

_client: Optional[AsyncOpenAI] = None


def _get_client() -> AsyncOpenAI:
    global _client
    if _client is None:
        _client = AsyncOpenAI(
            api_key=settings.deepseek_api_key,
            base_url=settings.deepseek_base_url,
        )
    return _client


@router.post("/copilot")
@limiter.limit("20/minute")
async def copilot_chat(
    request: Request,
    user: User = Depends(get_current_user),
):
    """Proxy chat completion requests to DeepSeek for the meeting Copilot."""
    body = await request.json()
    messages = body.get("messages", [])
    if not isinstance(messages, list) or len(messages) > 50:
        return {"error": "Invalid or too many messages (max 50)"}
    # Validate and sanitize message roles — block system role injection
    _allowed_roles = {"user", "assistant"}
    sanitized: list[dict] = []
    for m in messages:
        role = m.get("role", "")
        if role not in _allowed_roles:
            continue
        content = str(m.get("content", ""))[:20000]
        sanitized.append({"role": role, "content": content})
    if not sanitized:
        return {"error": "No valid messages provided"}
    # Cap total message content size to prevent cost attacks
    total_chars = sum(len(m["content"]) for m in sanitized)
    if total_chars > 100_000:
        return {"error": "Total message content too large (max 100k chars)"}
    temperature = min(max(body.get("temperature", 0.5), 0.0), 2.0)
    max_tokens = min(body.get("max_tokens", 2048), 4096)

    try:
        client = _get_client()
        response = await client.chat.completions.create(
            model="deepseek-chat",
            messages=sanitized,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        return {
            "choices": [
                {
                    "message": {
                        "role": "assistant",
                        "content": response.choices[0].message.content,
                    }
                }
            ]
        }
    except Exception as e:
        logger.exception("Copilot DeepSeek error: %s", e)
        return {"error": "Internal AI service error"}
