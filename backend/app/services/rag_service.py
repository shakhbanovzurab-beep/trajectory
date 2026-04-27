"""LightRAG-based per-channel knowledge graph RAG service."""

import asyncio
import logging
import os
from typing import Any

logger = logging.getLogger(__name__)

_rag_instances: dict[str, Any] = {}
_rag_locks: dict[str, asyncio.Lock] = {}

_RAG_BASE_DIR = "/data/rag"
_INGEST_BATCH = 50


def parse_rag_command(text: str) -> str | None:
    """Return the question if text is a @rag command, else None."""
    stripped = text.strip()
    if stripped.lower().startswith("@rag "):
        q = stripped[5:].strip()
        return q if q else None
    return None


def _rag_dir(channel_slug: str) -> str:
    return os.path.join(_RAG_BASE_DIR, channel_slug)


def _make_llm_func():
    """Return an async LLM function wrapping DeepSeek for LightRAG."""
    from app.config import settings
    from lightrag.llm.openai import openai_complete_if_cache

    async def llm_func(prompt, system_prompt=None, history_messages=None, **kwargs):
        if history_messages is None:
            history_messages = []
        return await openai_complete_if_cache(
            "deepseek-chat",
            prompt,
            system_prompt=system_prompt,
            history_messages=history_messages,
            api_key=settings.deepseek_api_key,
            base_url=settings.deepseek_base_url,
            **kwargs,
        )

    return llm_func


def _make_embed_func():
    """Return an embedding function using OpenAI text-embedding-3-small."""
    from app.config import settings
    from lightrag.llm.openai import openai_embedding
    from lightrag.utils import EmbeddingFunc

    async def embed_func(texts: list[str]) -> list[list[float]]:
        return await openai_embedding(
            texts,
            model="text-embedding-3-small",
            api_key=settings.openai_api_key,
            base_url="https://api.openai.com/v1",
        )

    return EmbeddingFunc(
        embedding_dim=1536,
        max_token_size=8192,
        func=embed_func,
    )


async def _init_rag(channel_slug: str) -> Any:
    """Initialize a LightRAG instance for the given channel."""
    from lightrag import LightRAG, QueryParam  # noqa: F401

    working_dir = _rag_dir(channel_slug)
    os.makedirs(working_dir, exist_ok=True)

    rag = LightRAG(
        working_dir=working_dir,
        llm_model_func=_make_llm_func(),
        embedding_func=_make_embed_func(),
    )
    await rag.ainit_storages()
    return rag


async def get_rag(channel_slug: str) -> Any:
    """Get or lazily initialize the LightRAG instance for a channel."""
    if channel_slug in _rag_instances:
        return _rag_instances[channel_slug]
    if channel_slug not in _rag_locks:
        _rag_locks[channel_slug] = asyncio.Lock()
    async with _rag_locks[channel_slug]:
        if channel_slug not in _rag_instances:
            rag = await _init_rag(channel_slug)
            _rag_instances[channel_slug] = rag
            asyncio.create_task(_ingest_history(channel_slug))
    return _rag_instances[channel_slug]


async def ingest_messages(channel_slug: str, texts: list[str]) -> None:
    """Ingest a list of text strings into the channel's RAG."""
    if not texts:
        return
    rag = await get_rag(channel_slug)
    # Chunk into batches to avoid overwhelming LightRAG
    for i in range(0, len(texts), _INGEST_BATCH):
        batch = texts[i : i + _INGEST_BATCH]
        combined = "\n\n".join(t for t in batch if t and t.strip())
        if combined:
            try:
                await rag.ainsert(combined)
            except Exception:
                logger.exception("RAG ingest error for channel %s batch %d", channel_slug, i)


async def maybe_ingest(channel_slug: str, text: str) -> None:
    """Ingest a single message if the channel's RAG is already active."""
    if channel_slug not in _rag_instances or not text:
        return
    asyncio.create_task(ingest_messages(channel_slug, [text]))


async def query_rag(channel_slug: str, question: str) -> str:
    """Query the channel's RAG and return an answer string."""
    from lightrag import QueryParam

    rag = await get_rag(channel_slug)
    try:
        result = await rag.aquery(question, param=QueryParam(mode="hybrid"))
        return result or "Ответ не найден в базе знаний канала."
    except Exception:
        logger.exception("RAG query error for channel %s", channel_slug)
        return "Ошибка при обращении к базе знаний канала."


async def _ingest_history(channel_slug: str) -> None:
    """Background task: ingest last 500 channel messages on first RAG init."""
    try:
        from app.database import async_session
        from app.models.channel import Channel, ChannelMessage
        from sqlalchemy import select

        async with async_session() as db:
            ch_r = await db.execute(select(Channel).where(Channel.slug == channel_slug))
            channel = ch_r.scalar_one_or_none()
            if not channel:
                return
            q = (
                select(ChannelMessage.text)
                .where(
                    ChannelMessage.channel_id == channel.id,
                    ChannelMessage.text.isnot(None),
                )
                .order_by(ChannelMessage.id.desc())
                .limit(500)
            )
            rows = (await db.execute(q)).scalars().all()
        texts = [t for t in rows if t and t.strip()]
        if texts:
            await ingest_messages(channel_slug, texts)
            logger.info("RAG: ingested %d historical messages for channel %s", len(texts), channel_slug)
    except Exception:
        logger.exception("RAG history ingestion failed for channel %s", channel_slug)
