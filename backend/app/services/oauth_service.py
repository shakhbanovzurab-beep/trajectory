"""OAuth-провайдеры: Yandex, GitHub. Plugin-архитектура через OAUTH_PROVIDERS."""

import secrets
from dataclasses import dataclass
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.models.oauth_account import OAuthAccount
from app.models.user import User, UserRole
from app.schemas.auth import TokenResponse
from app.services import auth_service
from app.services.http_client import shared_async_client


@dataclass(frozen=True)
class OAuthProfile:
    external_id: str
    email: str
    full_name: str
    avatar_url: str


class BaseProvider:
    name: str
    authorize_url: str
    token_url: str
    profile_url: str
    scope: str

    def __init__(self, client_id: str, client_secret: str, redirect_uri: str) -> None:
        self.client_id = client_id
        self.client_secret = client_secret
        self.redirect_uri = redirect_uri

    def build_authorize_url(self, state: str) -> str:
        params = {
            "client_id": self.client_id,
            "redirect_uri": self.redirect_uri,
            "response_type": "code",
            "scope": self.scope,
            "state": state,
        }
        return f"{self.authorize_url}?{urlencode(params)}"

    async def fetch_profile(self, code: str) -> OAuthProfile:
        client = shared_async_client()
        tokens = await self._exchange_code(client, code)
        profile_raw = await self._fetch_profile(client, tokens["access_token"])
        # Токен провайдера используется только в этом блоке для разовой
        # подгрузки профиля и далее не сохраняется (см. OAuthAccount).
        return self._normalize(profile_raw)

    async def _exchange_code(self, client: httpx.AsyncClient, code: str) -> dict:
        response = await client.post(
            self.token_url,
            data={
                "grant_type": "authorization_code",
                "code": code,
                "client_id": self.client_id,
                "client_secret": self.client_secret,
                "redirect_uri": self.redirect_uri,
            },
            headers={"Accept": "application/json"},
        )
        response.raise_for_status()
        return response.json()

    async def _fetch_profile(self, client: httpx.AsyncClient, access_token: str) -> dict:
        response = await client.get(
            self.profile_url,
            headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
        )
        response.raise_for_status()
        return response.json()

    def _normalize(self, profile: dict) -> OAuthProfile:  # pragma: no cover
        raise NotImplementedError


class YandexProvider(BaseProvider):
    name = "yandex"
    authorize_url = "https://oauth.yandex.ru/authorize"
    token_url = "https://oauth.yandex.ru/token"
    profile_url = "https://login.yandex.ru/info?format=json"
    scope = "login:email login:info login:avatar"

    def _normalize(self, profile: dict) -> OAuthProfile:
        return OAuthProfile(
            external_id=str(profile["id"]),
            email=profile.get("default_email", "") or profile.get("emails", [""])[0],
            full_name=profile.get("real_name") or profile.get("display_name", ""),
            avatar_url=_yandex_avatar(profile),
        )


def _yandex_avatar(profile: dict) -> str:
    avatar_id = profile.get("default_avatar_id")
    if not avatar_id or profile.get("is_avatar_empty"):
        return ""
    return f"https://avatars.yandex.net/get-yapic/{avatar_id}/islands-200"


class GitHubProvider(BaseProvider):
    name = "github"
    authorize_url = "https://github.com/login/oauth/authorize"
    token_url = "https://github.com/login/oauth/access_token"
    profile_url = "https://api.github.com/user"
    scope = "read:user user:email"

    async def _fetch_profile(self, client: httpx.AsyncClient, access_token: str) -> dict:
        # /user.email — пользовательский public-profile email; защищённо
        # резолвить только через /user/emails и брать только verified+primary.
        profile = await super()._fetch_profile(client, access_token)
        emails_resp = await client.get(
            "https://api.github.com/user/emails",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        profile["email"] = ""
        if emails_resp.status_code == 200:
            for email in emails_resp.json():
                if email.get("primary") and email.get("verified"):
                    profile["email"] = email["email"]
                    break
        return profile

    def _normalize(self, profile: dict) -> OAuthProfile:
        return OAuthProfile(
            external_id=str(profile["id"]),
            email=profile.get("email") or "",
            full_name=profile.get("name") or profile.get("login", ""),
            avatar_url=profile.get("avatar_url", ""),
        )


def build_provider(name: str, settings: Settings) -> BaseProvider:
    if name == "yandex":
        return YandexProvider(
            settings.yandex_client_id, settings.yandex_client_secret, settings.yandex_redirect_uri
        )
    if name == "github":
        return GitHubProvider(
            settings.github_client_id, settings.github_client_secret, settings.github_redirect_uri
        )
    raise HTTPException(status.HTTP_404_NOT_FOUND, f"Провайдер {name} не поддерживается")


def generate_state() -> str:
    return secrets.token_urlsafe(32)


async def resolve_or_create_user(
    session: AsyncSession, provider_name: str, profile: OAuthProfile
) -> User:
    existing = await session.execute(
        select(OAuthAccount).where(
            OAuthAccount.provider == provider_name,
            OAuthAccount.external_id == profile.external_id,
        )
    )
    account = existing.scalar_one_or_none()
    if account:
        return await session.get(User, account.user_id)

    # Намеренно НЕ ищем существующего юзера по email и не делаем silent
    # account-linking: это типовой вектор OAuth account takeover. Линковка
    # дополнительного провайдера к существующему аккаунту — отдельный flow
    # под аутентификацией владельца (будет в следующей фазе).
    user = User(
        email=profile.email or f"{provider_name}-{profile.external_id}@oauth.local",
        full_name=profile.full_name or "",
        avatar_url=profile.avatar_url,
        role=UserRole.student,
        is_email_verified=bool(profile.email),
    )
    session.add(user)
    await session.flush()

    session.add(
        OAuthAccount(
            user_id=user.id,
            provider=provider_name,
            external_id=profile.external_id,
            email=profile.email,
            display_name=profile.full_name or "",
            avatar_url=profile.avatar_url,
        )
    )
    await session.commit()
    await session.refresh(user)
    return user


async def complete_oauth_flow(
    session: AsyncSession, provider_name: str, code: str
) -> TokenResponse:
    provider = build_provider(provider_name, get_settings())
    profile = await provider.fetch_profile(code)
    user = await resolve_or_create_user(session, provider_name, profile)
    return await auth_service.issue_tokens(session, user)
