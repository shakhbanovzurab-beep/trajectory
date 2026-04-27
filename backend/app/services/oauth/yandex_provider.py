"""Yandex Passport OAuth.

Used to identify the user (Passport → Yandex ID) and to call Telemost (Phase 4)
via the Yandex 360 Business Admin API. Yandex 360 Calendar itself has no
public OAuth surface for events as of 2026 — we go through CalDAV + app
password (see ``caldav_provider.py``).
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

_AUTH_URL = "https://oauth.yandex.ru/authorize"
_TOKEN_URL = "https://oauth.yandex.ru/token"
_REVOKE_URL = "https://oauth.yandex.ru/revoke_token"
_USERINFO_URL = "https://login.yandex.ru/info"

_DEFAULT_SCOPES: tuple[str, ...] = ("login:email", "login:info")


class YandexOAuthProvider(OAuthProvider):
    provider_key = "yandex"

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
        # Yandex doesn't support `scope` as space-separated list — scopes are
        # pre-configured on the application side. We pass `state` and PKCE.
        params = {
            "response_type": "code",
            "client_id": settings.yandex_oauth_client_id,
            "redirect_uri": settings.yandex_oauth_redirect_uri,
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "force_confirm": "yes",
        }
        if extra_params:
            params.update(extra_params)
        return f"{_AUTH_URL}?{urlencode(params)}"

    async def exchange_code(self, *, code: str, code_verifier: str) -> TokenSet:
        data = {
            "grant_type": "authorization_code",
            "code": code,
            "client_id": settings.yandex_oauth_client_id,
            "client_secret": settings.yandex_oauth_client_secret,
            "code_verifier": code_verifier,
        }
        return await self._token_request(data)

    async def refresh(self, *, refresh_token: str) -> TokenSet:
        data = {
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
            "client_id": settings.yandex_oauth_client_id,
            "client_secret": settings.yandex_oauth_client_secret,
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
        data = {
            "access_token": token,
            "client_id": settings.yandex_oauth_client_id,
            "client_secret": settings.yandex_oauth_client_secret,
        }
        async with self._client() as http:
            await http.post(_REVOKE_URL, data=data)

    async def userinfo(self, *, access_token: str) -> UserInfo:
        async with self._client() as http:
            resp = await http.get(
                _USERINFO_URL,
                params={"format": "json"},
                headers={"Authorization": f"OAuth {access_token}"},
            )
            _raise_for_status(resp, "yandex.userinfo")
            data = resp.json()
        return UserInfo(
            external_id=str(data.get("id", "")),
            display_name=data.get("real_name") or data.get("display_name") or data.get("login"),
            email=data.get("default_email"),
            metadata={"login": data.get("login"), "is_avatar_empty": data.get("is_avatar_empty")},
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
    _raise_for_status(resp, "yandex.token")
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
