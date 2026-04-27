"""GitHub OAuth 2.0 (used for LMS git-tasks — creates repos in student's account).

GitHub uses the standard Authorization Code flow. The main quirks:
- No PKCE support (we still generate a `code_challenge` in state_store, but skip
  sending it — the verifier check happens locally on our side).
- `scope` uses space separator in the URL, comma in the token response.
- GitHub does not issue refresh tokens by default (user-to-server tokens now
  expire only if the app enables expiration in settings). We treat tokens as
  long-lived and only mark `expired` on 401 from the API.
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

_AUTH_URL = "https://github.com/login/oauth/authorize"
_TOKEN_URL = "https://github.com/login/oauth/access_token"
_USERINFO_URL = "https://api.github.com/user"

_DEFAULT_SCOPES: tuple[str, ...] = ("repo", "read:user")


class GitHubOAuthProvider(OAuthProvider):
    provider_key = "github"

    def __init__(self, http: httpx.AsyncClient | None = None) -> None:
        self._http = http

    @property
    def default_scopes(self) -> tuple[str, ...]:
        return _DEFAULT_SCOPES

    def authorize_url(
        self,
        *,
        state: str,
        code_challenge: str,  # noqa: ARG002 — GitHub doesn't support PKCE
        scopes: tuple[str, ...] | None = None,
        extra_params: dict | None = None,
    ) -> str:
        params = {
            "client_id": settings.github_oauth_client_id,
            "redirect_uri": settings.github_oauth_redirect_uri,
            "scope": " ".join(scopes or self.default_scopes),
            "state": state,
            "allow_signup": "true",
        }
        if extra_params:
            params.update(extra_params)
        return f"{_AUTH_URL}?{urlencode(params)}"

    async def exchange_code(
        self, *, code: str, code_verifier: str,  # noqa: ARG002
    ) -> TokenSet:
        data = {
            "client_id": settings.github_oauth_client_id,
            "client_secret": settings.github_oauth_client_secret,
            "code": code,
            "redirect_uri": settings.github_oauth_redirect_uri,
        }
        return await self._token_request(data)

    async def refresh(self, *, refresh_token: str) -> TokenSet:
        data = {
            "client_id": settings.github_oauth_client_id,
            "client_secret": settings.github_oauth_client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        }
        return await self._token_request(data)

    async def revoke(self, *, token: str) -> None:
        # GitHub revoke requires basic-auth with client_id/secret on
        # DELETE /applications/{client_id}/grant with {"access_token": token}.
        async with self._client() as http:
            await http.request(
                "DELETE",
                f"https://api.github.com/applications/{settings.github_oauth_client_id}/grant",
                auth=(
                    settings.github_oauth_client_id,
                    settings.github_oauth_client_secret,
                ),
                json={"access_token": token},
                headers={"Accept": "application/vnd.github+json"},
            )

    async def userinfo(self, *, access_token: str) -> UserInfo:
        async with self._client() as http:
            resp = await http.get(
                _USERINFO_URL,
                headers={
                    "Authorization": f"Bearer {access_token}",
                    "Accept": "application/vnd.github+json",
                },
            )
            _raise_for_status(resp, "github.userinfo")
            data = resp.json()
        return UserInfo(
            external_id=str(data["id"]),
            display_name=data.get("name") or data.get("login"),
            email=data.get("email"),
            metadata={"login": data.get("login"), "avatar_url": data.get("avatar_url")},
        )

    async def _token_request(self, data: dict) -> TokenSet:
        async with self._client() as http:
            resp = await http.post(
                _TOKEN_URL, data=data,
                headers={"Accept": "application/json"},
            )
        return _parse_token_response(resp)

    def _client(self) -> httpx.AsyncClient:
        if self._http is not None:
            return _NullCloser(self._http)
        return httpx.AsyncClient(timeout=20)


def _parse_token_response(resp: httpx.Response) -> TokenSet:
    if resp.status_code == 400:
        body = _safe_json(resp)
        if body.get("error") in {"bad_verification_code", "invalid_grant"}:
            raise InvalidGrantError(
                body.get("error_description") or body["error"],
            )
    _raise_for_status(resp, "github.token")
    payload = resp.json()
    if "error" in payload:
        raise InvalidGrantError(
            payload.get("error_description") or payload["error"],
        )
    expires_in = int(payload.get("expires_in", 0) or 0)
    expires_at = (
        datetime.now(timezone.utc) + timedelta(seconds=expires_in)
        if expires_in else None
    )
    raw_scope = payload.get("scope") or ""
    scopes = tuple(s for s in raw_scope.replace(",", " ").split() if s)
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
