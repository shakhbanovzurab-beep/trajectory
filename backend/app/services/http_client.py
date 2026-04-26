"""Один общий httpx.AsyncClient на процесс для исходящих HTTP-запросов.

OAuth, Mailgun, Timeweb и другие интеграции переиспользуют этот клиент,
чтобы не делать TLS-handshake на каждый вызов (~50–100 ms экономии RTT).
Жизненный цикл управляется FastAPI-lifespan: стартуем при поднятии
приложения, аккуратно закрываем при остановке.
"""

import httpx

_DEFAULT_TIMEOUT = httpx.Timeout(connect=10.0, read=30.0, write=15.0, pool=15.0)
_DEFAULT_LIMITS = httpx.Limits(
    max_connections=100,
    max_keepalive_connections=20,
    keepalive_expiry=30.0,
)

_async_client: httpx.AsyncClient | None = None


def start_shared_client() -> None:
    """Создать общий клиент. Идемпотентно — повторный вызов игнорируется."""
    global _async_client
    if _async_client is None:
        _async_client = httpx.AsyncClient(
            timeout=_DEFAULT_TIMEOUT,
            limits=_DEFAULT_LIMITS,
            follow_redirects=False,
        )


async def close_shared_client() -> None:
    """Аккуратно закрыть клиент при shutdown."""
    global _async_client
    if _async_client is not None:
        await _async_client.aclose()
        _async_client = None


def shared_async_client() -> httpx.AsyncClient:
    """Получить общий клиент. Если ещё не запущен — создать lazy."""
    if _async_client is None:
        start_shared_client()
    assert _async_client is not None
    return _async_client
