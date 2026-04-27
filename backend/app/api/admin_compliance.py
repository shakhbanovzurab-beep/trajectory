"""Admin-only compliance endpoints — DSR export + erasure.

Kept narrow on purpose: data handling decisions live in ``dsr_service``;
this module is just the HTTP surface. Requires admin role.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services import audit_service, dsr_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/admin/compliance", tags=["admin", "compliance"])


@router.get("/export")
async def export_user(
    user_id: str = Query(..., min_length=1),
    admin: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return every integration record we store about ``user_id``."""
    _require_admin(admin)
    await audit_service.log(
        db,
        action="compliance.export",
        user_id=admin.id,
        payload={"target_user_id": user_id},
    )
    return await dsr_service.export_user(db, user_id)


@router.post("/erase")
async def erase_user(
    user_id: str = Query(..., min_length=1),
    admin: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Revoke every integration artefact for ``user_id`` (152-ФЗ ст. 14)."""
    _require_admin(admin)
    receipt = await dsr_service.erase_user(db, user_id)
    await audit_service.log(
        db,
        action="compliance.erase",
        user_id=admin.id,
        payload={
            "target_user_id": user_id,
            "oauth_revoked": receipt.oauth_revoked,
            "mappings_deleted": receipt.mappings_deleted,
            "audit_anonymised": receipt.audit_entries_anonymised,
        },
    )
    return {
        "user_id": user_id,
        "oauth_revoked": receipt.oauth_revoked,
        "mappings_deleted": receipt.mappings_deleted,
        "audit_entries_anonymised": receipt.audit_entries_anonymised,
    }


def _require_admin(user: User) -> None:
    if not getattr(user, "is_admin", False):
        raise HTTPException(status_code=403, detail="Admin role required")
