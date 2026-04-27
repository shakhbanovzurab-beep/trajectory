"""Parse @username mentions from channel message text."""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User

_MENTION_RE = re.compile(r"@([A-Za-z0-9_]{1,30})")


async def parse_mentions(db: AsyncSession, text: str | None) -> list[dict]:
    """Extract @username matches, resolve to user IDs, return structured mentions.

    Unknown usernames silently dropped. Each returned item:
      {"user_id": str, "username": str, "offset": int, "length": int}
    """
    if not text:
        return []
    matches = list(_MENTION_RE.finditer(text))
    if not matches:
        return []
    usernames = list({m.group(1).lower() for m in matches})
    rows = await db.execute(
        select(User.id, User.username).where(
            User.username.in_(usernames),
        )
    )
    by_username = {u.lower(): (uid, u) for uid, u in rows.fetchall() if u}
    result = []
    seen: set[str] = set()
    for match in matches:
        key = match.group(1).lower()
        hit = by_username.get(key)
        if not hit or hit[0] in seen:
            continue
        seen.add(hit[0])
        result.append(
            {
                "user_id": hit[0],
                "username": hit[1],
                "offset": match.start(),
                "length": match.end() - match.start(),
            }
        )
    return result


def extract_mentioned_user_ids(mentions: list[dict] | None) -> list[str]:
    if not mentions:
        return []
    return [m["user_id"] for m in mentions if m.get("user_id")]
