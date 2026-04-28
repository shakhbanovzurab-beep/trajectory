"""REST API for OAuth integrations (connect / callback / revoke / list).

Mount: ``/api/integrations/oauth``. All endpoints require an authenticated user.
The ``return_to`` parameter rides the state through the IdP so the browser
lands back on the page the user started from (``EmployerIntegrations.tsx`` in
Phase 5).
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.oauth_account import OAuthAccount
from app.models.user import User
from app.services import oauth_service
from app.services.auth_service import get_current_user
from app.services.oauth.state_store import InvalidStateError
from app.utils.url_safety import UnsafeURLError, require_safe_url

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/integrations/oauth", tags=["integrations"])

_ALLOWED_PROVIDERS = frozenset({"google", "microsoft", "yandex", "github"})


@router.get("/{provider}/authorize")
async def authorize(
    provider: str,
    return_to: str = Query("/employer/settings/integrations"),
    user: User = Depends(get_current_user),
) -> dict:
    """Return the provider authorize URL. The frontend redirects to it."""
    _ensure_supported(provider)
    _validate_return_to(return_to)
    resp = await oauth_service.start_flow(
        user_id=user.id,
        provider_key=provider,
        return_to=return_to,
    )
    return {"authorize_url": resp.authorize_url}


@router.get("/{provider}/callback")
async def callback(
    provider: str,
    request: Request,
    code: str = Query(...),
    state: str = Query(...),
    db: AsyncSession = Depends(get_db),
) -> RedirectResponse:
    """Provider → Trajectory callback. Exchanges code, persists account, redirects."""
    _ensure_supported(provider)
    try:
        account = await oauth_service.handle_callback(
            db=db, provider_key=provider, state=state, code=code,
        )
    except InvalidStateError as exc:
        logger.info("OAuth callback state rejected: %s", exc)
        raise HTTPException(400, f"Invalid OAuth state: {exc}") from exc
    return_to = _return_to_from_state(request) or "/employer/settings/integrations"
    sep = "&" if "?" in return_to else "?"
    return RedirectResponse(
        url=f"{return_to}{sep}connected={account.provider}",
        status_code=302,
    )


@router.get("/accounts")
async def list_accounts(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    """All OAuth accounts owned by the current user."""
    result = await db.execute(
        select(OAuthAccount).where(OAuthAccount.user_id == user.id),
    )
    return [_serialize(acc) for acc in result.scalars().all()]


@router.post("/accounts/{account_id}/revoke")
async def revoke_account(
    account_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Revoke an OAuth account. 404 if it isn't the caller's."""
    owned = await _load_owned(db, account_id=account_id, user_id=user.id)
    await oauth_service.revoke(db=db, account_id=owned.id)
    return {"ok": True, "id": account_id}


def _ensure_supported(provider: str) -> None:
    if provider not in _ALLOWED_PROVIDERS:
        raise HTTPException(404, f"Provider not supported: {provider}")


def _validate_return_to(return_to: str) -> None:
    # Only allow relative paths — anything absolute is a redirect-off-domain risk.
    if not return_to.startswith("/"):
        try:
            require_safe_url(return_to)
        except UnsafeURLError as exc:
            raise HTTPException(400, f"Unsafe return_to: {exc}") from exc


def _return_to_from_state(request: Request) -> str | None:
    return request.query_params.get("return_to")


async def _load_owned(
    db: AsyncSession, *, account_id: str, user_id: str,
) -> OAuthAccount:
    result = await db.execute(
        select(OAuthAccount).where(
            OAuthAccount.id == account_id,
            OAuthAccount.user_id == user_id,
        ),
    )
    account = result.scalar_one_or_none()
    if account is None:
        raise HTTPException(404, "OAuth account not found")
    return account


def _serialize(account: OAuthAccount) -> dict:
    return {
        "id": account.id,
        "provider": account.provider,
        "external_account_id": account.external_account_id,
        "display_name": account.display_name,
        "scopes": account.scopes or [],
        "status": account.status,
        "expires_at": account.expires_at.isoformat() if account.expires_at else None,
        "last_refreshed_at": (
            account.last_refreshed_at.isoformat() if account.last_refreshed_at else None
        ),
        "last_error": account.last_error,
        "created_at": account.created_at.isoformat() if account.created_at else None,
    }
