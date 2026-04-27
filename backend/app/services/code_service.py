import httpx

from app.config import settings


def parse_code_command(text: str) -> str | None:
    """Return the query if text is a @code command, else None."""
    stripped = text.strip()
    if stripped.lower().startswith("@code "):
        q = stripped[6:].strip()
        return q if q else None
    return None


_SYSTEM = (
    "Ты — ассистент-разработчик. Объясняй код и концепции кратко и по делу. "
    "Используй Markdown: блоки кода с указанием языка, жирный для ключевых терминов. "
    "Отвечай на том же языке, на котором задан вопрос (русский или английский). "
    "Максимум 600 слов."
)


async def explain_code(query: str) -> str:
    """Ask DeepSeek to explain code/concept and return markdown."""
    if not settings.deepseek_api_key:
        return "DeepSeek API не настроен. Задайте `DEEPSEEK_API_KEY` в конфигурации."

    payload = {
        "model": "deepseek-chat",
        "messages": [
            {"role": "system", "content": _SYSTEM},
            {"role": "user", "content": query},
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
                json=payload,
                headers=headers,
            )
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"].strip()
    except Exception:
        return "Не удалось получить ответ от DeepSeek. Попробуйте позже."
