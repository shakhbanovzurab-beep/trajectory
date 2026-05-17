"""Admin email sender — custom emails with Trajectory branding."""

import asyncio
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services.auth_service import get_admin_user, _LOGO_IMG
from app.services.email_service import _send, _WRAPPER_START, _WRAPPER_END

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin/email", tags=["admin-email"])


class SendEmailRequest(BaseModel):
    subject: str
    body_html: str
    recipient_mode: str  # "all", "pro", "employers", "custom"
    custom_emails: Optional[list[str]] = None


class PreviewEmailRequest(BaseModel):
    subject: str
    body_html: str


def _build_admin_email(subject: str, body_html: str) -> str:
    """Wrap admin content in the standard Trajectory email template."""
    header = _WRAPPER_START.format(title=subject, logo=_LOGO_IMG)
    return header + body_html + _WRAPPER_END


_EXCLUDED_EMAILS = {
    "bot-book@system.local",
    "bot-github@system.local",
    "bot-arxiv@system.local",
    "bot-code@system.local",
    "bot-video@system.local",
    "bot-rag@system.local",
    "bot@x-trajectory.ru",
    "admin-import@system.local",
}


def _is_real_user(user: User) -> bool:
    return user.email not in _EXCLUDED_EMAILS


def _collect_recipient_emails(
    users: list[User],
    mode: str,
    custom_emails: list[str] | None,
) -> list[str]:
    """Return deduplicated email list based on recipient mode."""
    if mode == "custom":
        return list(set(custom_emails or []))
    real = [u for u in users if _is_real_user(u)]
    if mode == "pro":
        return [u.email for u in real if u.subscription_plan]
    if mode == "employers":
        return [u.email for u in real if u.is_employer]
    return [u.email for u in real]


@router.post("/preview")
async def preview_email(
    body: PreviewEmailRequest,
    admin: User = Depends(get_admin_user),
):
    """Return rendered HTML for admin to preview before sending."""
    html = _build_admin_email(body.subject, body.body_html)
    return {"html": html}


@router.post("/send")
async def send_admin_email(
    body: SendEmailRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Send a branded email to selected recipients."""
    if not body.subject.strip() or not body.body_html.strip():
        raise HTTPException(status_code=400, detail="Subject and body required")

    result = await db.execute(select(User).where(User.is_blocked.is_(False)))
    all_users = list(result.scalars().all())
    emails = _collect_recipient_emails(all_users, body.recipient_mode, body.custom_emails)

    if not emails:
        raise HTTPException(status_code=400, detail="No recipients found")

    html = _build_admin_email(body.subject, body.body_html)

    success = 0
    failed = 0
    for email in emails:
        ok = await asyncio.to_thread(_send, email, body.subject, html)
        if ok:
            success += 1
        else:
            failed += 1

    logger.info(
        "Admin email sent by %s: subject=%s, success=%d, failed=%d",
        admin.email, body.subject, success, failed,
    )
    return {"success": success, "failed": failed, "total": len(emails)}


@router.get("/stats")
async def get_email_stats(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Return recipient counts for each mode."""
    not_bot = User.email.notin_(_EXCLUDED_EMAILS)
    total = (await db.execute(
        select(func.count()).select_from(User).where(
            User.is_blocked.is_(False), not_bot,
        )
    )).scalar() or 0
    pro = (await db.execute(
        select(func.count()).select_from(User).where(
            User.is_blocked.is_(False), not_bot,
            User.subscription_plan.isnot(None),
        )
    )).scalar() or 0
    employers = (await db.execute(
        select(func.count()).select_from(User).where(
            User.is_blocked.is_(False), not_bot,
            User.is_employer.is_(True),
        )
    )).scalar() or 0
    return {"all": total, "pro": pro, "employers": employers}
