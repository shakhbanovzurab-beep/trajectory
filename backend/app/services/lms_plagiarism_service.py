"""Lightweight code-similarity detector (Schleimer-Winnowing).

Not an anti-adversary system — it catches students who copy-paste solutions,
not those who deliberately obfuscate. Tokenize → normalize → k-gram hash →
winnow → compare fingerprint sets with Jaccard.

Trigger: after a student submits to a `python`/`sql` step the background
worker calls `scan_submission(step_id, submission_id)` which enqueues
comparisons against all other submissions for the same step.
"""

from __future__ import annotations

import hashlib
import re
import tokenize
from io import BytesIO
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import LMSPlagiarismMatch, LMSSubmission

K_GRAM = 5
WINDOW = 4
FLAG_THRESHOLD = 70  # similarity % above which we record a match


def _strip_python(code: str) -> str:
    """Keep only NAME/NUMBER/OP tokens (drop comments, strings, newlines)."""
    keep_types = {tokenize.NAME, tokenize.NUMBER, tokenize.OP}
    pieces: list[str] = []
    try:
        for tok in tokenize.tokenize(BytesIO(code.encode()).readline):
            if tok.type in keep_types:
                pieces.append(tok.string.lower())
    except (tokenize.TokenizeError, IndentationError):
        return re.sub(r"\s+", " ", code.lower())
    return " ".join(pieces)


def _strip_sql(code: str) -> str:
    stripped = re.sub(r"--.*?$", "", code, flags=re.MULTILINE)
    stripped = re.sub(r"/\*.*?\*/", "", stripped, flags=re.DOTALL)
    stripped = re.sub(r"'[^']*'", "STR", stripped)
    stripped = re.sub(r'"[^"]*"', "STR", stripped)
    return re.sub(r"\s+", " ", stripped.lower()).strip()


def _normalize(code: str, language: str) -> str:
    return _strip_python(code) if language == "python" else _strip_sql(code)


def _md5_int(data: bytes) -> int:
    # Locality-preserving k-gram hash; MD5 is fine here (not crypto).
    digest = hashlib.md5(data, usedforsecurity=False).hexdigest()
    return int(digest[:8], 16)


def _kgram_hashes(text: str) -> list[int]:
    if len(text) < K_GRAM:
        return [_md5_int(text.encode())]
    return [
        _md5_int(text[i : i + K_GRAM].encode())
        for i in range(len(text) - K_GRAM + 1)
    ]


def _winnow(hashes: list[int]) -> set[int]:
    """Pick the min hash from each sliding window. Preserves locality."""
    if len(hashes) <= WINDOW:
        return {min(hashes)} if hashes else set()
    picks: set[int] = set()
    for i in range(len(hashes) - WINDOW + 1):
        window = hashes[i : i + WINDOW]
        picks.add(min(window))
    return picks


def fingerprint(code: str, language: str) -> set[int]:
    return _winnow(_kgram_hashes(_normalize(code, language)))


def jaccard_similarity(a: set[int], b: set[int]) -> int:
    if not a or not b:
        return 0
    inter = len(a & b)
    union = len(a | b)
    if union == 0:
        return 0
    return int(round(inter * 100.0 / union))


def _code_from_submission(sub: LMSSubmission) -> str | None:
    content = sub.content or {}
    if isinstance(content, dict):
        code = content.get("code") or content.get("answer")
        if isinstance(code, str):
            return code
    return None


async def _save_match(
    db: AsyncSession, step_id: int, a_id: int, b_id: int, similarity: int,
) -> None:
    ordered_a, ordered_b = sorted((a_id, b_id))
    db.add(LMSPlagiarismMatch(
        step_id=step_id, submission_a_id=ordered_a, submission_b_id=ordered_b,
        similarity=similarity, method="winnowing",
    ))
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()


async def scan_submission(
    db: AsyncSession, submission_id: int, language: str,
) -> list[dict[str, Any]]:
    new_sub = await db.get(LMSSubmission, submission_id)
    if new_sub is None:
        raise HTTPException(404, "Отправка не найдена")
    new_code = _code_from_submission(new_sub)
    if not new_code:
        return []

    prior = (
        await db.execute(
            select(LMSSubmission)
            .where(
                LMSSubmission.step_id == new_sub.step_id,
                LMSSubmission.id != submission_id,
                LMSSubmission.user_id != new_sub.user_id,
            ),
        )
    ).scalars().all()

    new_fp = fingerprint(new_code, language)
    matches: list[dict[str, Any]] = []
    for other in prior:
        code = _code_from_submission(other)
        if not code:
            continue
        sim = jaccard_similarity(new_fp, fingerprint(code, language))
        if sim >= FLAG_THRESHOLD:
            await _save_match(db, new_sub.step_id, submission_id, other.id, sim)
            matches.append({"submission_id": other.id, "similarity": sim})
    return matches


async def list_flags(
    db: AsyncSession, course_id: int, min_similarity: int = FLAG_THRESHOLD,
) -> list[dict[str, Any]]:
    """List plagiarism matches grouped by course (via joined steps)."""
    from app.models.lms import LMSLesson, LMSModule, LMSStep  # local
    q = (
        select(LMSPlagiarismMatch, LMSSubmission)
        .join(LMSStep, LMSStep.id == LMSPlagiarismMatch.step_id)
        .join(LMSLesson, LMSLesson.id == LMSStep.lesson_id)
        .join(LMSModule, LMSModule.id == LMSLesson.module_id)
        .join(LMSSubmission, LMSSubmission.id == LMSPlagiarismMatch.submission_a_id)
        .where(
            LMSModule.course_id == course_id,
            LMSPlagiarismMatch.similarity >= min_similarity,
        )
        .order_by(LMSPlagiarismMatch.created_at.desc())
        .limit(200)
    )
    rows = (await db.execute(q)).all()
    return [
        {
            "id": m.id, "step_id": m.step_id,
            "submission_a_id": m.submission_a_id,
            "submission_b_id": m.submission_b_id,
            "user_a_id": sub_a.user_id, "user_b_id": "?",
            "similarity": m.similarity, "reviewed": m.reviewed,
            "created_at": m.created_at,
        }
        for m, sub_a in rows
    ]
