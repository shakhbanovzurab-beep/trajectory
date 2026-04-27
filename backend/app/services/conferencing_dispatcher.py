"""Pick a conferencing provider, fetch its OAuth token, create the meeting.

Priority:
    1. Explicit override on the interview.
    2. Employer's saved default provider (CompanyProfile.default_conference_provider).
    3. Global LiveKit fallback — always available.

OAuth-backed providers (Zoom / Meet / Teams / Telemost) look up the user's
account via ``oauth_accounts``; if it's missing or revoked, we degrade to
LiveKit rather than erroring out the whole schedule call.
"""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.oauth_account import OAuthAccount
from app.services import oauth_service
from app.services.conferencing.base import (
    ConferencingProvider,
    MeetingArtifact,
    MeetingRequest,
)
from app.services.conferencing.google_meet_provider import GoogleMeetConferencingProvider
from app.services.conferencing.livekit_provider import LiveKitConferencingProvider
from app.services.conferencing.teams_provider import TeamsConferencingProvider
from app.services.conferencing.telemost_provider import TelemostConferencingProvider
from app.services.conferencing.zoom_provider import ZoomConferencingProvider

logger = logging.getLogger(__name__)

_PROVIDERS: dict[str, ConferencingProvider] = {
    "livekit": LiveKitConferencingProvider(),
    "zoom": ZoomConferencingProvider(),
    "google_meet": GoogleMeetConferencingProvider(),
    "teams": TeamsConferencingProvider(),
    "telemost": TelemostConferencingProvider(),
}

# Which oauth_accounts.provider value powers each conferencing provider.
_OAUTH_KEY: dict[str, str] = {
    "zoom": "zoom",
    "google_meet": "google",
    "teams": "microsoft",
    "telemost": "yandex",
}


def get_provider(key: str) -> ConferencingProvider:
    provider = _PROVIDERS.get(key)
    if provider is None:
        raise KeyError(f"Unknown conferencing provider: {key!r}")
    return provider


async def create_meeting(
    db: AsyncSession,
    *,
    user_id: str,
    preferred: str | None,
    employer_default: str | None,
    request: MeetingRequest,
) -> MeetingArtifact:
    """Try preferred → employer default → LiveKit. Never raises on provider down."""
    chain = _resolution_chain(preferred, employer_default)
    last_error: Exception | None = None
    for candidate in chain:
        try:
            provider = get_provider(candidate)
        except KeyError as exc:
            last_error = exc
            continue
        try:
            return await _invoke_create(db, user_id, provider, request)
        except Exception as exc:  # noqa: BLE001 — downgrade on any provider failure
            logger.info("Conferencing provider %s failed: %s", candidate, exc)
            last_error = exc
    raise RuntimeError(
        f"All conferencing providers failed for user={user_id}: {last_error}",
    )


async def cancel_meeting(
    db: AsyncSession,
    *,
    user_id: str,
    provider_key: str,
    meeting_id: str,
) -> None:
    """Tear down a previously created meeting. Missing OAuth → silently no-op."""
    try:
        provider = get_provider(provider_key)
    except KeyError:
        return
    access_token = await _token_for(db, user_id, provider)
    if provider.requires_oauth and access_token is None:
        return
    await provider.cancel_meeting(meeting_id=meeting_id, access_token=access_token)


def _resolution_chain(preferred: str | None, employer_default: str | None) -> tuple[str, ...]:
    chain: list[str] = []
    for candidate in (preferred, employer_default, "livekit"):
        if candidate and candidate not in chain:
            chain.append(candidate)
    return tuple(chain)


async def _invoke_create(
    db: AsyncSession,
    user_id: str,
    provider: ConferencingProvider,
    request: MeetingRequest,
) -> MeetingArtifact:
    access_token = await _token_for(db, user_id, provider)
    if provider.requires_oauth and access_token is None:
        raise RuntimeError(
            f"Conferencing provider {provider.provider_key} requires OAuth; user has no account",
        )
    return await provider.create_meeting(request=request, access_token=access_token)


async def _token_for(
    db: AsyncSession, user_id: str, provider: ConferencingProvider,
) -> str | None:
    if not provider.requires_oauth:
        return None
    oauth_provider_key = _OAUTH_KEY.get(provider.provider_key)
    if oauth_provider_key is None:
        return None
    account = await _lookup_account(db, user_id, oauth_provider_key)
    if account is None or account.status != "active":
        return None
    return await oauth_service.get_access_token(db=db, account_id=account.id)


async def _lookup_account(
    db: AsyncSession, user_id: str, provider_key: str,
) -> OAuthAccount | None:
    result = await db.execute(
        select(OAuthAccount)
        .where(OAuthAccount.user_id == user_id, OAuthAccount.provider == provider_key)
        .limit(1),
    )
    return result.scalar_one_or_none()
