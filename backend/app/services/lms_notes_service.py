"""User-authored study notes saved from course content."""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import LMSLesson, LMSModule, LMSNote, LMSStep


_MAX_NOTE_CHARS = 10_000
_MAX_CONTEXT_CHARS = 5_000


async def _course_id_for_step(db: AsyncSession, step_id: int) -> int:
    r = await db.execute(
        select(LMSModule.course_id)
        .join(LMSLesson, LMSLesson.module_id == LMSModule.id)
        .join(LMSStep, LMSStep.lesson_id == LMSLesson.id)
        .where(LMSStep.id == step_id),
    )
    course_id = r.scalar_one_or_none()
    if course_id is None:
        raise HTTPException(status_code=404, detail="Шаг не найден")
    return int(course_id)


def _serialize(note: LMSNote, step_title: str | None) -> dict[str, Any]:
    return {
        "id": note.id,
        "course_id": note.course_id,
        "step_id": note.step_id,
        "step_title": step_title,
        "text": note.text,
        "context": note.context,
        "created_at": note.created_at,
    }


async def create_note(
    db: AsyncSession, user_id: str, step_id: int,
    text: str, context: str | None,
) -> dict[str, Any]:
    clean_text = (text or "").strip()[:_MAX_NOTE_CHARS]
    if not clean_text:
        raise HTTPException(status_code=400, detail="Пустая заметка")
    course_id = await _course_id_for_step(db, step_id)
    note = LMSNote(
        user_id=user_id,
        course_id=course_id,
        step_id=step_id,
        text=clean_text,
        context=(context or None) and context[:_MAX_CONTEXT_CHARS],
    )
    db.add(note)
    await db.commit()
    await db.refresh(note)
    return _serialize(note, None)


async def list_user_notes(
    db: AsyncSession, user_id: str,
    course_id: int | None, step_id: int | None,
) -> list[dict[str, Any]]:
    query = select(LMSNote).where(LMSNote.user_id == user_id)
    if course_id is not None:
        query = query.where(LMSNote.course_id == course_id)
    if step_id is not None:
        query = query.where(LMSNote.step_id == step_id)
    query = query.order_by(LMSNote.created_at.desc())
    rows = await db.execute(query)
    notes = list(rows.scalars().all())
    step_titles = await _step_titles(db, [n.step_id for n in notes])
    return [_serialize(n, step_titles.get(n.step_id)) for n in notes]


async def _step_titles(
    db: AsyncSession, step_ids: list[int],
) -> dict[int, str]:
    if not step_ids:
        return {}
    r = await db.execute(
        select(LMSStep.id, LMSStep.title).where(LMSStep.id.in_(set(step_ids))),
    )
    return {row[0]: row[1] for row in r.all()}


async def delete_note(db: AsyncSession, user_id: str, note_id: int) -> None:
    r = await db.execute(
        select(LMSNote).where(LMSNote.id == note_id, LMSNote.user_id == user_id),
    )
    note = r.scalar_one_or_none()
    if not note:
        raise HTTPException(status_code=404, detail="Заметка не найдена")
    await db.delete(note)
    await db.commit()
