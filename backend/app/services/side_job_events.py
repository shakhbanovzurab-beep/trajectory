"""Side-job event fan-out: notification DB rows + email + push.

Centralised dispatcher invoked by submission/dispute/escrow services so that
each lifecycle event reaches users through the same set of channels:
- in-app notification (`Notification` row, drives the inbox UI)
- email via `email_service.send_side_job_event`
- web-push via `push_service.send_push_to_user`
"""

from __future__ import annotations

import asyncio
import logging
from typing import Iterable

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob
from app.models.user import User
from app.services import email_service, notification_service, push_service

logger = logging.getLogger(__name__)


def _link_for(job_id: str) -> str:
    return f"/side-jobs/{job_id}"


async def _user_emails(db: AsyncSession, user_ids: Iterable[str]) -> dict[str, tuple[str, str]]:
    out: dict[str, tuple[str, str]] = {}
    for uid in set(user_ids):
        user = await db.get(User, uid)
        if user:
            out[uid] = (user.email, user.name)
    return out


def _send_emails(
    recipients: dict[str, tuple[str, str]], kind: str, job: SideJob, note: str | None,
) -> None:
    for email, name in recipients.values():
        try:
            asyncio.create_task(
                asyncio.to_thread(
                    email_service.send_side_job_event, email, name, kind, job.title, job.id, note,
                )
            )
        except RuntimeError:
            email_service.send_side_job_event(email, name, kind, job.title, job.id, note)


async def _send_push(user_ids: Iterable[str], title: str, body: str | None, link: str) -> None:
    payload = {"title": title, "body": body or "", "url": link}
    for uid in set(user_ids):
        try:
            await push_service.send_push_to_user(uid, payload)
        except Exception as exc:
            logger.warning("push failed user=%s: %s", uid, exc)


async def emit(
    db: AsyncSession,
    *,
    job: SideJob,
    kind: str,
    user_ids: Iterable[str],
    title: str,
    body: str | None = None,
    note: str | None = None,
    payload: dict | None = None,
) -> None:
    """Emit a side-job event: write notifications, fire email + push."""
    targets = [u for u in set(user_ids) if u]
    if not targets:
        return
    link = _link_for(job.id)
    await notification_service.fan_out(
        db, targets, kind=kind, title=title, body=body, link_url=link, payload=payload,
    )
    from app.api.ws import broadcast_side_job_unread
    for uid in targets:
        await broadcast_side_job_unread(uid)
    recipients = await _user_emails(db, targets)
    _send_emails(recipients, kind, job, note)
    await _send_push(targets, title, body, link)


def participants(job: SideJob) -> list[str]:
    """Default audience for a job event: employer + assigned student (if any)."""
    audience: list[str] = [job.employer_id]
    if job.assigned_student_id:
        audience.append(job.assigned_student_id)
    return audience
