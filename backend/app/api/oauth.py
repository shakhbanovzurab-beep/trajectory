"""OAuth авторизация: /authorize → внешний провайдер → /callback → токены."""

import redis.asyncio as redis
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db import get_session
from app.schemas.auth import TokenResponse
from app.services import oauth_service

router = APIRouter(prefix="/api/auth/oauth", tags=["auth"])

_STATE_TTL_SEC = 600
_redis: redis.Redis | None = None


def _state_client() -> redis.Redis:
    global _redis
    if _redis is None:
        _redis = redis.from_url(get_settings().redis_url, decode_responses=True)
    return _redis


def _state_key(state: str) -> str:
    return f"oauth:state:{state}"


@router.get("/{provider}/authorize")
async def authorize(provider: str) -> RedirectResponse:
    provider_impl = oauth_service.build_provider(provider, get_settings())
    state = oauth_service.generate_state()
    await _state_client().setex(_state_key(state), _STATE_TTL_SEC, provider)
    return RedirectResponse(provider_impl.build_authorize_url(state))


@router.get("/{provider}/callback", response_model=TokenResponse)
async def callback(
    provider: str,
    code: str,
    state: str,
    session: AsyncSession = Depends(get_session),
) -> TokenResponse:
    stored = await _state_client().get(_state_key(state))
    if stored != provider:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Невалидный state")
    await _state_client().delete(_state_key(state))
    return await oauth_service.complete_oauth_flow(session, provider, code)
