"""CalDAV "provider" — not OAuth, but fits the same seat in our abstraction.

Users paste an app-password / server URL (Yandex 360 calendar, Nextcloud,
Fastmail, iCloud). We treat the app-password as the "access token" and
encrypt it the same way via crypto_service. There is no refresh flow, no
authorize URL — connections are configured through a dedicated API endpoint,
not the OAuth dance. We still surface the same ``OAuthProvider`` interface
so the orchestrator stays uniform.
"""

from __future__ import annotations

from urllib.parse import urlparse

from app.services.oauth.base import (
    OAuthProvider,
    TokenSet,
    UserInfo,
)

_DEFAULT_SCOPES: tuple[str, ...] = ("caldav:rw",)


class CalDAVProvider(OAuthProvider):
    """CalDAV adapter: ``access_token`` holds the app-password, ``expires_at``
    is set far in the future, there's no refresh."""

    provider_key = "caldav"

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
        raise NotImplementedError(
            "CalDAV uses direct credentials, not an authorize URL — "
            "see /api/integrations/caldav/connect",
        )

    async def exchange_code(self, *, code: str, code_verifier: str) -> TokenSet:
        raise NotImplementedError("CalDAV has no code-exchange step")

    async def refresh(self, *, refresh_token: str) -> TokenSet:
        raise NotImplementedError("CalDAV has no refresh flow")

    async def revoke(self, *, token: str) -> None:
        # Nothing to revoke server-side; local row is deleted by oauth_service.
        return None

    async def userinfo(self, *, access_token: str) -> UserInfo:
        raise NotImplementedError(
            "CalDAV identity is the account email the user typed into the "
            "connect form; fetched at connect time, not over the network.",
        )

    @staticmethod
    def parse_server_url(raw: str) -> str:
        """Normalize a user-provided CalDAV URL — enforce HTTPS and strip
        any embedded credentials before we persist it.
        """
        parsed = urlparse(raw.strip())
        if parsed.scheme != "https":
            raise ValueError("CalDAV server URL must use https://")
        if not parsed.hostname:
            raise ValueError("CalDAV server URL missing host")
        port = f":{parsed.port}" if parsed.port else ""
        path = parsed.path or "/"
        return f"https://{parsed.hostname}{port}{path.rstrip('/')}/"
