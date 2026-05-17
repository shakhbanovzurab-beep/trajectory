"""Provider-level OAuth behavior: URL building, token parsing, error mapping."""

from __future__ import annotations

import httpx
import pytest
import respx

from app.config import settings
from app.services.oauth.base import InvalidGrantError, TransientOAuthError
from app.services.oauth.google_provider import GoogleOAuthProvider
from app.services.oauth.microsoft_provider import MicrosoftOAuthProvider
from app.services.oauth.yandex_provider import YandexOAuthProvider


@pytest.fixture(autouse=True)
def _oauth_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "google_oauth_client_id", "google-cid")
    monkeypatch.setattr(settings, "google_oauth_client_secret", "google-secret")
    monkeypatch.setattr(
        settings, "google_oauth_redirect_uri", "https://x-trajectory.ru/cb/google",
    )
    monkeypatch.setattr(settings, "microsoft_oauth_client_id", "ms-cid")
    monkeypatch.setattr(settings, "microsoft_oauth_client_secret", "ms-secret")
    monkeypatch.setattr(settings, "microsoft_oauth_tenant", "common")
    monkeypatch.setattr(
        settings, "microsoft_oauth_redirect_uri", "https://x-trajectory.ru/cb/ms",
    )
    monkeypatch.setattr(settings, "yandex_oauth_client_id", "ya-cid")
    monkeypatch.setattr(settings, "yandex_oauth_client_secret", "ya-secret")
    monkeypatch.setattr(
        settings, "yandex_oauth_redirect_uri", "https://x-trajectory.ru/cb/yandex",
    )


def test_google_authorize_url_has_required_params():
    url = GoogleOAuthProvider().authorize_url(
        state="state123",
        code_challenge="challenge123",
    )
    assert "client_id=google-cid" in url
    assert "code_challenge=challenge123" in url
    assert "code_challenge_method=S256" in url
    assert "access_type=offline" in url
    assert "prompt=consent" in url
    assert "scope=openid+email+profile" in url
    assert "state=state123" in url


def test_microsoft_authorize_url_uses_tenant():
    url = MicrosoftOAuthProvider().authorize_url(
        state="s", code_challenge="c",
    )
    assert "login.microsoftonline.com/common/oauth2/v2.0/authorize" in url
    assert "client_id=ms-cid" in url
    assert "response_mode=query" in url


def test_yandex_authorize_url():
    url = YandexOAuthProvider().authorize_url(state="s", code_challenge="c")
    assert url.startswith("https://oauth.yandex.ru/authorize?")
    assert "client_id=ya-cid" in url
    assert "force_confirm=yes" in url


@respx.mock
async def test_google_token_exchange_success():
    respx.post("https://oauth2.googleapis.com/token").respond(
        200,
        json={
            "access_token": "at-1",
            "refresh_token": "rt-1",
            "expires_in": 3600,
            "scope": "openid email",
            "token_type": "Bearer",
        },
    )
    async with httpx.AsyncClient() as http:
        provider = GoogleOAuthProvider(http=http)
        tokens = await provider.exchange_code(code="c", code_verifier="v")
    assert tokens.access_token == "at-1"
    assert tokens.refresh_token == "rt-1"
    assert "openid" in tokens.scopes


@respx.mock
async def test_google_invalid_grant_maps_to_typed_error():
    respx.post("https://oauth2.googleapis.com/token").respond(
        400, json={"error": "invalid_grant", "error_description": "expired"},
    )
    async with httpx.AsyncClient() as http:
        provider = GoogleOAuthProvider(http=http)
        with pytest.raises(InvalidGrantError):
            await provider.refresh(refresh_token="rt-dead")


@respx.mock
async def test_google_5xx_maps_to_transient_error():
    respx.post("https://oauth2.googleapis.com/token").respond(503, text="down")
    async with httpx.AsyncClient() as http:
        provider = GoogleOAuthProvider(http=http)
        with pytest.raises(TransientOAuthError):
            await provider.refresh(refresh_token="rt")


@respx.mock
async def test_google_refresh_preserves_existing_refresh_token():
    """Google usually omits refresh_token on refresh responses."""
    respx.post("https://oauth2.googleapis.com/token").respond(
        200,
        json={
            "access_token": "at-new",
            "expires_in": 3600,
            "scope": "openid",
            "token_type": "Bearer",
        },
    )
    async with httpx.AsyncClient() as http:
        provider = GoogleOAuthProvider(http=http)
        tokens = await provider.refresh(refresh_token="rt-original")
    assert tokens.access_token == "at-new"
    assert tokens.refresh_token == "rt-original"


@respx.mock
async def test_microsoft_invalid_grant_maps_to_typed_error():
    respx.post("https://login.microsoftonline.com/common/oauth2/v2.0/token").respond(
        400, json={"error": "invalid_grant", "error_description": "AADSTS700082"},
    )
    async with httpx.AsyncClient() as http:
        provider = MicrosoftOAuthProvider(http=http)
        with pytest.raises(InvalidGrantError):
            await provider.refresh(refresh_token="rt")


@respx.mock
async def test_yandex_userinfo_parsed():
    respx.get("https://login.yandex.ru/info").respond(
        200,
        json={
            "id": "1234567",
            "login": "ivan.p",
            "default_email": "ivan.p@yandex.ru",
            "real_name": "Иван Петров",
        },
    )
    async with httpx.AsyncClient() as http:
        provider = YandexOAuthProvider(http=http)
        info = await provider.userinfo(access_token="at")
    assert info.external_id == "1234567"
    assert info.email == "ivan.p@yandex.ru"
    assert info.display_name == "Иван Петров"
