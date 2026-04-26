"""Парсинг и резолв @username-упоминаний.

Алгоритм:
1. `extract_usernames(body)` — regex по `@[a-z0-9_]{3,30}` (lowercase),
   возвращает уникальные имена в порядке появления.
2. `resolve_to_user_ids(session, usernames, university_id)` — берёт всех
   пользователей с таким username; если есть `university_id`, ограничивает
   тем же вузом (mentions не утекают между tenant-ами).
3. Сервисы сообщений сохраняют список user_id в колонку `mentions` и
   используют его для broadcast/уведомлений.
"""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User

_MENTION_RE = re.compile(r"@([a-zA-Z0-9_]{3,30})")


def extract_usernames(body: str) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for match in _MENTION_RE.finditer(body or ""):
        name = match.group(1).lower()
        if name in seen:
            continue
        seen.add(name)
        out.append(name)
    return out


async def resolve_to_user_ids(
    session: AsyncSession,
    usernames: list[str],
    university_id: int | None,
) -> list[int]:
    if not usernames:
        return []
    query = select(User.id).where(User.username.in_(usernames), User.is_active.is_(True))
    if university_id is not None:
        query = query.where(User.university_id == university_id)
    result = await session.execute(query)
    return [row[0] for row in result]


async def parse_and_resolve(
    session: AsyncSession, body: str, university_id: int | None
) -> list[int]:
    usernames = extract_usernames(body)
    return await resolve_to_user_ids(session, usernames, university_id)
