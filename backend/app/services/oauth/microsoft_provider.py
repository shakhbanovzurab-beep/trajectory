"""Microsoft Identity (Azure AD v2) OAuth — Graph Calendar + Teams meetings.

Endpoint shape is intentionally the same as ``google_provider``: the caller
picks a provider at runtime and everything downstream is identical. The MS
tenant is configurable (``common`` for multi-tenant, a tenant GUID to lock
to a single org) via ``settings.microsoft_oauth_tenant``.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx

from app.config import settings
from app.services.oauth.base import (
    InvalidGrantError,
    OAuthProvider,
    TokenSet,
    TransientOAuthError,
    UserInfo,
)

_USERINFO_URL = "https://graph.microsoft.com/v1.0/me"

_DEFAULT_SCOPES: tuple[str, ...] = (
    "openid",
    "email",
    "profile",
    "offline_access",
    "User.Read",
    "Calendars.ReadWrite",
    "MailboxSettings.Read",
    "OnlineMeetings.ReadWrite",
)


def _authority() -> str:
    return f"https://login.microsoftonline.com/{settings.microsoft_oauth_tenant}"


class MicrosoftOAuthProvider(OAuthProvider):
    provider_key = "microsoft"

    def __init__(self, http: httpx.AsyncClient | None = None) -> None:
        self._http = http

    @property
    def default_scopes(self) -> tuple[str, ...]:
        return _DEFAULT_SCOPES

    def authorize_url(
        self,
        *,
        state: str,
        code_challenge: str,
        scopes: tuple[str, ...] | None = None,
        extra_params: dict | None = None,
    ) -> str:
        params = {
            "client_id": settings.microsoft_oauth_client_id,
            "redirect_uri": settings.microsoft_oauth_redirect_uri,
            "response_type": "code",
            "scope": " ".join(scopes or self.default_scopes),
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "response_mode": "query",
            "prompt": "select_account",
        }
        if extra_params:
            params.update(extra_params)
        return f"{_authority()}/oauth2/v2.0/authorize?{urlencode(params)}"

    async def exchange_code(self, *, code: str, code_verifier: str) -> TokenSet:
        data = {
            "client_id": settings.microsoft_oauth_client_id,
            "client_secret": settings.microsoft_oauth_client_secret,
            "code": code,
            "code_verifier": code_verifier,
            "grant_type": "authorization_code",
            "redirect_uri": settings.microsoft_oauth_redirect_uri,
            "scope": " ".join(self.default_scopes),
        }
        return await self._token_request(data)

    async def refresh(self, *, refresh_token: str) -> TokenSet:
        data = {
            "client_id": settings.microsoft_oauth_client_id,
            "client_secret": settings.microsoft_oauth_client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
            "scope": " ".join(self.default_scopes),
        }
        tokens = await self._token_request(data)
        if tokens.refresh_token is None:
            return TokenSet(
                access_token=tokens.access_token,
                refresh_token=refresh_token,
                expires_at=tokens.expires_at,
                scopes=tokens.scopes,
                raw=tokens.raw,
            )
        return tokens

    async def revoke(self, *, token: str) -> None:
        # Microsoft doesn't expose a public revoke endpoint for delegated tokens;
        # the user must disconnect from https://account.live.com/consent/Manage.
        # We still wipe local state (done by oauth_service.revoke).
        return None

    async def userinfo(self, *, access_token: str) -> UserInfo:
        async with self._client() as http:
            resp = await http.get(
                _USERINFO_URL,
                headers={"Authorization": f"Bearer {access_token}"},
            )
            _raise_for_status(resp, "microsoft.userinfo")
            data = resp.json()
        external_id = data.get("id") or data.get("userPrincipalName") or ""
        return UserInfo(
            external_id=external_id,
            display_name=data.get("displayName") or data.get("userPrincipalName"),
            email=data.get("mail") or data.get("userPrincipalName"),
            metadata={"tenant": settings.microsoft_oauth_tenant},
        )

    async def _token_request(self, data: dict) -> TokenSet:
        url = f"{_authority()}/oauth2/v2.0/token"
        async with self._client() as http:
            resp = await http.post(url, data=data)
        return _parse_token_response(resp)

    def _client(self) -> httpx.AsyncClient:
        if self._http is not None:
            return _NullCloser(self._http)
        return httpx.AsyncClient(timeout=20)


def _parse_token_response(resp: httpx.Response) -> TokenSet:
    if resp.status_code == 400:
        body = _safe_json(resp)
        if body.get("error") == "invalid_grant":
            raise InvalidGrantError(body.get("error_description") or "invalid_grant")
    _raise_for_status(resp, "microsoft.token")
    payload = resp.json()
    expires_in = int(payload.get("expires_in", 3600))
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    scopes = tuple((payload.get("scope") or "").split()) or ()
    return TokenSet(
        access_token=payload["access_token"],
        refresh_token=payload.get("refresh_token"),
        expires_at=expires_at,
        scopes=scopes,
        raw=payload,
    )


def _raise_for_status(resp: httpx.Response, op: str) -> None:
    if 500 <= resp.status_code < 600:
        raise TransientOAuthError(f"{op} {resp.status_code}: {resp.text[:200]}")
    if resp.status_code >= 400:
        raise RuntimeError(f"{op} {resp.status_code}: {resp.text[:200]}")


def _safe_json(resp: httpx.Response) -> dict:
    try:
        return resp.json()
    except Exception:  # noqa: BLE001
        return {}


class _NullCloser:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def __aenter__(self) -> httpx.AsyncClient:
        return self._http

    async def __aexit__(self, *exc: object) -> None:
        return None
