"""Append-only audit log for admin actions and FSM overrides."""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import AuditLogEntry


async def record(
    db: AsyncSession,
    *,
    actor_id: str | None,
    actor_role: str | None,
    side_job_id: str | None,
    action: str,
    before: dict | None = None,
    after: dict | None = None,
    ip: str | None = None,
) -> AuditLogEntry:
    entry = AuditLogEntry(
        actor_id=actor_id,
        actor_role=actor_role,
        side_job_id=side_job_id,
        action=action,
        before=before,
        after=after,
        ip=ip,
    )
    db.add(entry)
    return entry
