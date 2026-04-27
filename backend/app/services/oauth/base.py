"""Provider-agnostic OAuth 2.0 surface.

Every calendar/conferencing provider we integrate with implements this ABC.
Concrete providers are thin wrappers around httpx calls — we intentionally
avoid vendor SDKs in this layer so that mocking via respx is straightforward
and the refresh race logic is identical across providers.

Security notes:
- ``authorize_url`` MUST include the caller's CSRF ``state`` verbatim and a
  PKCE ``code_challenge``; ``exchange_code`` verifies both.
- ``refresh`` is expected to be idempotent under concurrent callers — callers
  serialise with the DB lock in ``oauth_service``.
"""

from __future__ import annotations

import abc
from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class TokenSet:
    """Access/refresh tokens returned by exchange_code or refresh."""

    access_token: str
    refresh_token: str | None
    expires_at: datetime
    scopes: tuple[str, ...]
    raw: dict  # provider-specific extras (id_token, ext_expires_in, ...)


@dataclass(frozen=True)
class UserInfo:
    """Identity of the connected account — used as external_account_id."""

    external_id: str
    display_name: str | None
    email: str | None
    metadata: dict


class OAuthProvider(abc.ABC):
    """Minimal surface every OAuth-or-CalDAV provider must implement."""

    provider_key: str  # "google" | "microsoft" | "yandex" | "caldav" | ...

    @abc.abstractmethod
    def authorize_url(
        self,
        *,
        state: str,
        code_challenge: str,
        scopes: tuple[str, ...] | None = None,
        extra_params: dict | None = None,
    ) -> str:
        """Build the provider's Authorization Endpoint URL."""

    @abc.abstractmethod
    async def exchange_code(
        self,
        *,
        code: str,
        code_verifier: str,
    ) -> TokenSet:
        """Exchange an authorization code for an access/refresh token pair."""

    @abc.abstractmethod
    async def refresh(self, *, refresh_token: str) -> TokenSet:
        """Issue a fresh access token from a refresh token."""

    @abc.abstractmethod
    async def revoke(self, *, token: str) -> None:
        """Revoke a token with the provider (best-effort)."""

    @abc.abstractmethod
    async def userinfo(self, *, access_token: str) -> UserInfo:
        """Return identity details for the token holder."""

    @property
    @abc.abstractmethod
    def default_scopes(self) -> tuple[str, ...]:
        """Scopes to request when the caller doesn't specify any."""


class InvalidGrantError(Exception):
    """The refresh token is no longer valid — user must re-auth."""


class TransientOAuthError(Exception):
    """Network or 5xx error — caller can retry with backoff."""
