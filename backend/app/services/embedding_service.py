"""Embedding service using sentence-transformers for semantic search.

Loads multilingual-e5-small (118 MB) on first call, generates 384-dim
embeddings on CPU.  Typical latency: ~15 ms per text, ~200 ms for a
batch of 50.
"""
from __future__ import annotations

import asyncio
import logging
import re
from typing import TYPE_CHECKING

from sqlalchemy import text as sa_text
from sqlalchemy.ext.asyncio import AsyncSession

if TYPE_CHECKING:
    from sentence_transformers import SentenceTransformer

logger = logging.getLogger(__name__)

MODEL_NAME = "intfloat/multilingual-e5-small"
EMBED_DIM = 384

_model: SentenceTransformer | None = None


def _get_model() -> SentenceTransformer:
    """Lazy-load the model on first use."""
    global _model  # noqa: PLW0603
    if _model is None:
        from sentence_transformers import SentenceTransformer
        logger.info("Loading embedding model %s ...", MODEL_NAME)
        _model = SentenceTransformer(MODEL_NAME)
        logger.info("Embedding model loaded (dim=%d)", EMBED_DIM)
    return _model


_TAG_RE = re.compile(r"<[^>]+>")


def _strip_html(text: str) -> str:
    return _TAG_RE.sub(" ", text)


# ── Public helpers ───────────────────────────────────────────


def embed_text(text: str) -> list[float]:
    """Generate a single embedding vector from text."""
    model = _get_model()
    vec = model.encode(f"query: {text}", normalize_embeddings=True)
    return vec.tolist()


async def embed_text_async(text: str) -> list[float]:
    """Off-loop embedding: model load + encode run in a worker thread.

    Keeps the event loop responsive (and the worker reachable for health
    checks) while the first call downloads/loads the model.
    """
    return await asyncio.to_thread(embed_text, text)


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Generate embeddings for a batch of texts."""
    model = _get_model()
    prefixed = [f"query: {t}" for t in texts]
    vecs = model.encode(prefixed, normalize_embeddings=True, batch_size=64)
    return vecs.tolist()


# ── Vacancy embedding ────────────────────────────────────────


def vacancy_text(vacancy) -> str:
    """Build a searchable text from vacancy fields.

    Delegates to the construction text builder when construction-domain
    fields are present (Phase 1).
    """
    parts = [vacancy.title or ""]
    if vacancy.company:
        parts.append(vacancy.company)
    if vacancy.direction and vacancy.direction != "Other":
        parts.append(vacancy.direction)
    if vacancy.key_skills:
        parts.append(", ".join(vacancy.key_skills[:15]))
    if vacancy.description:
        desc = _strip_html(vacancy.description)[:1500]
        parts.append(desc)

    # Append construction-domain context when available.
    construction_extra = _construction_vacancy_text(vacancy)
    if construction_extra:
        parts.append(construction_extra)

    return " | ".join(p for p in parts if p)


def _construction_vacancy_text(vacancy) -> str:
    """Extra text from construction-domain vacancy fields (≤30 lines).

    Adds documentation sections, top-5 required tools, and top-3
    normative docs so the embedding carries domain-specific signal.
    """
    fragments: list[str] = []

    if getattr(vacancy, "documentation_section", None):
        sections = vacancy.documentation_section
        if isinstance(sections, list):
            fragments.append("разделы: " + ", ".join(sections[:5]))

    if getattr(vacancy, "required_tools", None):
        tools = vacancy.required_tools
        if isinstance(tools, list):
            slugs = [t.get("tool_slug", "") for t in tools[:5] if isinstance(t, dict)]
            if slugs:
                fragments.append("инструменты: " + ", ".join(slugs))

    if getattr(vacancy, "required_normatives", None):
        norms = vacancy.required_normatives
        if isinstance(norms, list):
            fragments.append("нормативы: " + ", ".join(norms[:3]))

    if getattr(vacancy, "object_types", None):
        obj = vacancy.object_types
        if isinstance(obj, list):
            fragments.append("объекты: " + ", ".join(obj[:3]))

    return " | ".join(fragments)


def embed_vacancy(vacancy) -> list[float]:
    """Generate embedding for a single vacancy."""
    return embed_text(vacancy_text(vacancy))


# ── User/resume embedding ───────────────────────────────────


def user_text(user) -> str:
    """Build a searchable text from user profile + resume.

    Enriched with construction-profile data when available.
    """
    parts = []
    onb = user.onboarding or {}
    if user.job_title:
        parts.append(user.job_title)
    if onb.get("desired_direction"):
        parts.append(onb["desired_direction"])
    skills = onb.get("skills", [])
    if isinstance(skills, list) and skills:
        parts.append(", ".join(skills[:15]))
    if user.resume_text:
        parts.append(user.resume_text[:2000])

    # Append construction profile context.
    construction_extra = _construction_user_text(user)
    if construction_extra:
        parts.append(construction_extra)

    return " | ".join(p for p in parts if p)


def _construction_user_text(user) -> str:
    """Extra text from a user's construction student profile.

    Reads the ``construction_student_profile`` relationship via a
    lazy attribute access pattern.  If the profile model isn't loaded
    on ``user``, we try a dict-style fallback that works during
    embedding backfill (where the profile may be pre-loaded as a dict).
    """
    # Try to access a pre-loaded construction profile dict.
    profile = getattr(user, "_construction_profile_cache", None)
    if profile is None:
        return ""

    fragments: list[str] = []

    roles = profile.get("target_roles", [])
    if roles:
        from app.catalogues.construction.roles import SLUG_TO_ROLE
        labels = [SLUG_TO_ROLE[s].label_ru for s in roles if s in SLUG_TO_ROLE]
        if labels:
            fragments.append("роли: " + ", ".join(labels[:4]))

    tools = profile.get("tool_levels", {})
    if tools:
        # top-5 tools with level >= 3
        top = sorted(
            ((slug, lvl) for slug, lvl in tools.items() if lvl >= 3),
            key=lambda x: x[1], reverse=True,
        )[:5]
        if top:
            fragments.append("инструменты: " + ", ".join(s for s, _ in top))

    skills = profile.get("specialized_skills", [])
    if skills:
        fragments.append("навыки: " + ", ".join(skills[:5]))

    norms = profile.get("normative_docs", [])
    if norms:
        fragments.append("нормативы: " + ", ".join(norms[:3]))

    return " | ".join(fragments)


def embed_user(user) -> list[float]:
    """Generate embedding for a user profile."""
    return embed_text(user_text(user))


# ── DB operations ────────────────────────────────────────────


async def ensure_pgvector(db: AsyncSession) -> None:
    """Create pgvector extension if not exists."""
    await db.execute(sa_text("CREATE EXTENSION IF NOT EXISTS vector"))
    await db.commit()


async def backfill_vacancy_embeddings(db: AsyncSession, batch_size: int = 100) -> int:
    """Generate embeddings for vacancies that don't have one yet."""
    from app.models.vacancy import Vacancy
    from sqlalchemy import select

    result = await db.execute(
        select(Vacancy).where(Vacancy.embedding.is_(None), Vacancy.archived.is_(False))
    )
    vacancies = result.scalars().all()
    if not vacancies:
        return 0

    total = 0
    for i in range(0, len(vacancies), batch_size):
        batch = vacancies[i: i + batch_size]
        texts = [vacancy_text(v) for v in batch]
        vecs = embed_texts(texts)
        for v, vec in zip(batch, vecs):
            v.embedding = vec
        await db.commit()
        total += len(batch)
        logger.info("Backfilled %d/%d vacancy embeddings", total, len(vacancies))

    return total


async def backfill_user_embeddings(db: AsyncSession, batch_size: int = 100) -> int:
    """Generate embeddings for users that don't have one yet."""
    from app.models.user import User
    from sqlalchemy import select

    result = await db.execute(
        select(User).where(
            User.embedding.is_(None),
            User.is_employer.is_(False),
            User.resume_text.isnot(None),
        )
    )
    users = result.scalars().all()
    if not users:
        return 0

    total = 0
    for i in range(0, len(users), batch_size):
        batch = users[i: i + batch_size]
        texts = [user_text(u) for u in batch]
        vecs = embed_texts(texts)
        for u, vec in zip(batch, vecs):
            u.embedding = vec
        await db.commit()
        total += len(batch)
        logger.info("Backfilled %d/%d user embeddings", total, len(users))

    return total
