"""Google OAuth 2.0 (used for Google Calendar + Meet)."""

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

_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
_TOKEN_URL = "https://oauth2.googleapis.com/token"
_REVOKE_URL = "https://oauth2.googleapis.com/revoke"
_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"

_DEFAULT_SCOPES: tuple[str, ...] = (
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/calendar.events",
    "https://www.googleapis.com/auth/calendar.readonly",
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
)


class GoogleOAuthProvider(OAuthProvider):
    provider_key = "google"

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
            "client_id": settings.google_oauth_client_id,
            "redirect_uri": settings.google_oauth_redirect_uri,
            "response_type": "code",
            "scope": " ".join(scopes or self.default_scopes),
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "access_type": "offline",
            "prompt": "consent",
            "include_granted_scopes": "true",
        }
        if extra_params:
            params.update(extra_params)
        return f"{_AUTH_URL}?{urlencode(params)}"

    async def exchange_code(self, *, code: str, code_verifier: str) -> TokenSet:
        data = {
            "client_id": settings.google_oauth_client_id,
            "client_secret": settings.google_oauth_client_secret,
            "code": code,
            "code_verifier": code_verifier,
            "grant_type": "authorization_code",
            "redirect_uri": settings.google_oauth_redirect_uri,
        }
        return await self._token_request(data)

    async def refresh(self, *, refresh_token: str) -> TokenSet:
        data = {
            "client_id": settings.google_oauth_client_id,
            "client_secret": settings.google_oauth_client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        }
        tokens = await self._token_request(data)
        # Google often omits refresh_token on refresh — keep the original.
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
        async with self._client() as http:
            await http.post(_REVOKE_URL, data={"token": token})

    async def userinfo(self, *, access_token: str) -> UserInfo:
        async with self._client() as http:
            resp = await http.get(
                _USERINFO_URL,
                headers={"Authorization": f"Bearer {access_token}"},
            )
            _raise_for_status(resp, "google.userinfo")
            data = resp.json()
        return UserInfo(
            external_id=data["sub"],
            display_name=data.get("name") or data.get("email"),
            email=data.get("email"),
            metadata={"picture": data.get("picture"), "hd": data.get("hd")},
        )

    async def _token_request(self, data: dict) -> TokenSet:
        async with self._client() as http:
            resp = await http.post(_TOKEN_URL, data=data)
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
    _raise_for_status(resp, "google.token")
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
    """Wraps an injected httpx client so ``async with`` doesn't close it."""

    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def __aenter__(self) -> httpx.AsyncClient:
        return self._http

    async def __aexit__(self, *exc: object) -> None:
        return None
