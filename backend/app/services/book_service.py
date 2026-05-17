import asyncio
import logging

import httpx

from app.config import settings
from app.services import s3_service

logger = logging.getLogger(__name__)

_BOOK_PREFIX = "books/"

_FIND_SYSTEM = (
    "You are a book finder assistant. Given a user's book query (possibly in Russian or "
    "English, possibly with typos), select the SINGLE best matching book from the list.\n"
    "Respond with ONLY the exact S3 key of the best match, as provided in the list.\n"
    "If no book is a reasonable match, respond with: NONE"
)


def parse_book_command(text: str) -> str | None:
    """Return the query if text is an @book command, else None."""
    stripped = text.strip()
    if stripped.lower().startswith("@book "):
        q = stripped[6:].strip()
        return q if q else None
    return None


def _list_books_sync() -> list[dict]:
    """List PDF objects under books/ prefix in S3."""
    client, bucket = s3_service._client_and_bucket()
    paginator = client.get_paginator("list_objects_v2")
    books = []
    for page in paginator.paginate(Bucket=bucket, Prefix=_BOOK_PREFIX):
        for obj in page.get("Contents", []):
            key = obj["Key"]
            if key == _BOOK_PREFIX or not key.lower().endswith(".pdf"):
                continue
            name = key[len(_BOOK_PREFIX):]
            books.append({"key": key, "name": name, "size": obj["Size"]})
    return books


def _build_pick_payload(query: str, books: list[dict]) -> dict:
    book_list = "\n".join(b["key"] for b in books)
    return {
        "model": "deepseek-chat",
        "messages": [
            {"role": "system", "content": _FIND_SYSTEM},
            {"role": "user", "content": f"Query: {query}\n\nAvailable books:\n{book_list}"},
        ],
        "max_tokens": 200,
        "temperature": 0.0,
    }


async def _pick_with_deepseek(query: str, books: list[dict]) -> str | None:
    """Ask DeepSeek to select the best matching book key."""
    if not settings.deepseek_api_key or not books:
        return None
    headers = {
        "Authorization": f"Bearer {settings.deepseek_api_key}",
        "Content-Type": "application/json",
    }
    payload = _build_pick_payload(query, books)
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                f"{settings.deepseek_base_url}/chat/completions",
                json=payload, headers=headers,
            )
            resp.raise_for_status()
            chosen = resp.json()["choices"][0]["message"]["content"].strip()
            return None if chosen == "NONE" else chosen
    except Exception:
        return None


def _fallback_match(query: str, books: list[dict]) -> str | None:
    """Simple substring fallback when DeepSeek is unavailable."""
    q = query.lower()
    for b in books:
        if q in b["name"].lower():
            return b["key"]
    return None


def _find_book_meta(key: str, books: list[dict]) -> tuple[str, int] | None:
    """Return (display_name, size) for a given key from the books list."""
    for b in books:
        if b["key"] == key:
            return b["name"], b["size"]
    return None


async def find_book(query: str) -> tuple[str, str, int] | None:
    """Return (s3_key, display_name, size_bytes) for the best matching book, or None."""
    try:
        books = await asyncio.to_thread(_list_books_sync)
    except Exception:
        logger.exception("Failed to list books from S3")
        return None

    if not books:
        return None

    chosen_key = await _pick_with_deepseek(query, books)
    if not chosen_key:
        chosen_key = _fallback_match(query, books)
    if not chosen_key:
        return None

    meta = _find_book_meta(chosen_key, books)
    if meta is None:
        return None

    name, size = meta
    return chosen_key, name, size
