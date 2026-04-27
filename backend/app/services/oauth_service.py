"""High-level OAuth orchestration: start flow, handle callback, manage tokens.

Provider modules (``app.services.oauth.*``) are narrow — they speak the wire
protocol of one IdP each. This module owns everything *around* them:
    - persisting OAuthAccount rows with encrypted tokens
    - minting/consuming CSRF state + PKCE verifier via state_store
    - race-safe refresh (lock via status='refreshing' + retry from DB)
    - translating InvalidGrantError into status='expired' for UI to re-auth
    - picking the right provider from the registry

All token bytes crossing this module are encrypted at persistence boundary;
nothing downstream should store them raw.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.oauth_account import OAuthAccount
from app.services import crypto_service
from app.services.oauth import state_store
from app.services.oauth.base import (
    InvalidGrantError,
    OAuthProvider,
    TokenSet,
    TransientOAuthError,
    UserInfo,
)
from app.services.oauth.caldav_provider import CalDAVProvider
from app.services.oauth.github_provider import GitHubOAuthProvider
from app.services.oauth.google_provider import GoogleOAuthProvider
from app.services.oauth.microsoft_provider import MicrosoftOAuthProvider
from app.services.oauth.yandex_provider import YandexOAuthProvider
from app.utils.metrics import oauth_refresh_failures_total, oauth_refresh_success_total

logger = logging.getLogger(__name__)

# Leeway before expires_at at which we lazily refresh on get_access_token.
_REFRESH_LEEWAY = timedelta(seconds=90)

_PROVIDERS: dict[str, OAuthProvider] = {
    "google": GoogleOAuthProvider(),
    "microsoft": MicrosoftOAuthProvider(),
    "yandex": YandexOAuthProvider(),
    "caldav": CalDAVProvider(),
    "github": GitHubOAuthProvider(),
}


def get_provider(provider_key: str) -> OAuthProvider:
    """Look up a registered provider by key. Raises for unknown keys."""
    try:
        return _PROVIDERS[provider_key]
    except KeyError as exc:
        raise ValueError(f"Unknown OAuth provider: {provider_key!r}") from exc


@dataclass(frozen=True)
class AuthorizeResponse:
    """What the API handler needs to redirect the user to the provider."""

    authorize_url: str
    state: str


async def start_flow(
    *,
    user_id: str,
    provider_key: str,
    return_to: str,
    scopes: tuple[str, ...] | None = None,
) -> AuthorizeResponse:
    """Begin an Authorization Code + PKCE flow. Returns the URL to redirect to."""
    provider = get_provider(provider_key)
    verifier = state_store.new_code_verifier()
    challenge = state_store.code_challenge_for(verifier)
    state = await state_store.issue_state(
        user_id=user_id,
        provider=provider_key,
        return_to=return_to,
        code_verifier=verifier,
    )
    url = provider.authorize_url(
        state=state,
        code_challenge=challenge,
        scopes=scopes,
    )
    return AuthorizeResponse(authorize_url=url, state=state)


async def handle_callback(
    *,
    db: AsyncSession,
    provider_key: str,
    state: str,
    code: str,
) -> OAuthAccount:
    """Complete the flow: verify state, exchange code, upsert OAuthAccount."""
    provider = get_provider(provider_key)
    payload = await state_store.consume_state(state, expected_provider=provider_key)
    tokens = await provider.exchange_code(code=code, code_verifier=payload.code_verifier)
    info = await provider.userinfo(access_token=tokens.access_token)
    return await _upsert_account(
        db,
        user_id=payload.user_id,
        provider_key=provider_key,
        tokens=tokens,
        info=info,
    )


async def get_access_token(
    *,
    db: AsyncSession,
    account_id: str,
) -> str:
    """Return a valid access_token, transparently refreshing if near expiry."""
    account = await _get_account(db, account_id)
    if not _needs_refresh(account):
        return crypto_service.decrypt_str(bytes(account.access_token_enc))
    return await _refresh_account(db, account)


async def revoke(*, db: AsyncSession, account_id: str) -> None:
    """Revoke with the provider (best-effort) and mark the row revoked."""
    account = await _get_account(db, account_id)
    provider = get_provider(account.provider)
    if account.access_token_enc:
        try:
            token = crypto_service.decrypt_str(bytes(account.access_token_enc))
            await provider.revoke(token=token)
        except Exception as exc:  # noqa: BLE001 — best-effort
            logger.info("Provider revoke failed for %s: %s", account.id, exc)
    await db.execute(
        update(OAuthAccount)
        .where(OAuthAccount.id == account.id)
        .values(status="revoked", access_token_enc=None, refresh_token_enc=None),
    )
    await db.commit()


async def due_for_refresh(
    db: AsyncSession,
    *,
    within: timedelta = timedelta(minutes=5),
    limit: int = 100,
) -> list[OAuthAccount]:
    """Pull accounts whose access_token expires soon — called by cron."""
    threshold = datetime.now(timezone.utc) + within
    result = await db.execute(
        select(OAuthAccount)
        .where(
            OAuthAccount.status == "active",
            OAuthAccount.refresh_token_enc.is_not(None),
            OAuthAccount.expires_at.is_not(None),
            OAuthAccount.expires_at <= threshold,
        )
        .limit(limit),
    )
    return list(result.scalars().all())


async def _upsert_account(
    db: AsyncSession,
    *,
    user_id: str,
    provider_key: str,
    tokens: TokenSet,
    info: UserInfo,
) -> OAuthAccount:
    existing = await db.execute(
        select(OAuthAccount).where(
            OAuthAccount.user_id == user_id,
            OAuthAccount.provider == provider_key,
            OAuthAccount.external_account_id == info.external_id,
        ),
    )
    account = existing.scalar_one_or_none()
    enc_access = crypto_service.encrypt_str(tokens.access_token)
    enc_refresh = (
        crypto_service.encrypt_str(tokens.refresh_token) if tokens.refresh_token else None
    )
    if account is None:
        account = OAuthAccount(
            user_id=user_id,
            provider=provider_key,
            external_account_id=info.external_id,
            display_name=info.display_name,
            access_token_enc=enc_access,
            refresh_token_enc=enc_refresh,
            expires_at=tokens.expires_at,
            scopes=list(tokens.scopes),
            status="active",
            provider_metadata=info.metadata or None,
        )
        db.add(account)
    else:
        account.access_token_enc = enc_access
        if enc_refresh is not None:
            account.refresh_token_enc = enc_refresh
        account.expires_at = tokens.expires_at
        account.scopes = list(tokens.scopes)
        account.status = "active"
        account.last_error = None
        account.consecutive_refresh_failures = 0
        account.display_name = info.display_name or account.display_name
        account.provider_metadata = info.metadata or account.provider_metadata
    await db.commit()
    await db.refresh(account)
    return account


async def _get_account(db: AsyncSession, account_id: str) -> OAuthAccount:
    result = await db.execute(
        select(OAuthAccount).where(OAuthAccount.id == account_id),
    )
    account = result.scalar_one_or_none()
    if account is None:
        raise LookupError(f"OAuthAccount {account_id} not found")
    return account


def _needs_refresh(account: OAuthAccount) -> bool:
    if not account.access_token_enc:
        return True
    if account.expires_at is None:
        return False  # CalDAV-style accounts have no expiry
    expires_aware = _as_utc(account.expires_at)
    return expires_aware - _REFRESH_LEEWAY <= datetime.now(timezone.utc)


async def _refresh_account(db: AsyncSession, account: OAuthAccount) -> str:
    if account.refresh_token_enc is None:
        raise InvalidGrantError(f"OAuthAccount {account.id} has no refresh token")
    if not await _acquire_refresh_lock(db, account.id):
        # Another worker won — re-read and use its fresh token.
        refreshed = await _get_account(db, account.id)
        if _needs_refresh(refreshed):
            raise TransientOAuthError("concurrent refresh race; retry")
        return crypto_service.decrypt_str(bytes(refreshed.access_token_enc))
    return await _perform_refresh(db, account)


async def _acquire_refresh_lock(db: AsyncSession, account_id: Any) -> bool:
    result = await db.execute(
        update(OAuthAccount)
        .where(OAuthAccount.id == account_id, OAuthAccount.status == "active")
        .values(status="refreshing")
        .returning(OAuthAccount.id),
    )
    won = result.first() is not None
    await db.commit()
    return won


async def _perform_refresh(db: AsyncSession, account: OAuthAccount) -> str:
    provider = get_provider(account.provider)
    refresh_token = crypto_service.decrypt_str(bytes(account.refresh_token_enc))
    try:
        tokens = await provider.refresh(refresh_token=refresh_token)
    except InvalidGrantError as exc:
        await _mark_expired(db, account, str(exc))
        oauth_refresh_failures_total.labels(account.provider, "invalid_grant").inc()
        raise
    except TransientOAuthError as exc:
        await _unlock_with_error(db, account, "transient", str(exc))
        oauth_refresh_failures_total.labels(account.provider, "network").inc()
        raise
    access_token = await _store_refreshed(db, account, tokens)
    oauth_refresh_success_total.labels(account.provider).inc()
    return access_token


async def _store_refreshed(
    db: AsyncSession, account: OAuthAccount, tokens: TokenSet,
) -> str:
    enc_access = crypto_service.encrypt_str(tokens.access_token)
    enc_refresh = (
        crypto_service.encrypt_str(tokens.refresh_token) if tokens.refresh_token else None
    )
    values: dict[str, Any] = {
        "access_token_enc": enc_access,
        "expires_at": tokens.expires_at,
        "status": "active",
        "last_refreshed_at": datetime.now(timezone.utc),
        "last_error": None,
        "consecutive_refresh_failures": 0,
    }
    if enc_refresh is not None:
        values["refresh_token_enc"] = enc_refresh
    await db.execute(
        update(OAuthAccount).where(OAuthAccount.id == account.id).values(**values),
    )
    await db.commit()
    return tokens.access_token


async def _mark_expired(db: AsyncSession, account: OAuthAccount, reason: str) -> None:
    await db.execute(
        update(OAuthAccount)
        .where(OAuthAccount.id == account.id)
        .values(
            status="expired",
            last_error=reason[:500],
            consecutive_refresh_failures=account.consecutive_refresh_failures + 1,
        ),
    )
    await db.commit()


async def _unlock_with_error(
    db: AsyncSession, account: OAuthAccount, new_status: str, reason: str,
) -> None:
    await db.execute(
        update(OAuthAccount)
        .where(OAuthAccount.id == account.id)
        .values(
            status="active" if new_status == "transient" else new_status,
            last_error=reason[:500],
            consecutive_refresh_failures=account.consecutive_refresh_failures + 1,
        ),
    )
    await db.commit()


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)
