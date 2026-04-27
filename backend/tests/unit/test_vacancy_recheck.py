"""check_vacancy_archived must distinguish 404, 200+archived, and transient errors.

A transient 500 or network error MUST NOT cause the recheck job to
mis-archive a still-live vacancy.
"""

from __future__ import annotations

import httpx
import pytest

from app.parser.hh_client import hh_client


def _client_with(handler) -> httpx.AsyncClient:
    transport = httpx.MockTransport(handler)
    return httpx.AsyncClient(transport=transport)


@pytest.mark.asyncio
async def test_404_marks_archived():
    async with _client_with(lambda req: httpx.Response(404)) as client:
        assert await hh_client.check_vacancy_archived(client, "1") is True


@pytest.mark.asyncio
async def test_active_payload_returns_false():
    async with _client_with(lambda req: httpx.Response(200, json={"archived": False})) as client:
        assert await hh_client.check_vacancy_archived(client, "2") is False


@pytest.mark.asyncio
async def test_archived_payload_returns_true():
    async with _client_with(lambda req: httpx.Response(200, json={"archived": True})) as client:
        assert await hh_client.check_vacancy_archived(client, "3") is True


@pytest.mark.asyncio
async def test_server_error_returns_none_not_archived():
    async with _client_with(lambda req: httpx.Response(500)) as client:
        # Transient error must never false-archive a live vacancy.
        assert await hh_client.check_vacancy_archived(client, "4") is None


@pytest.mark.asyncio
async def test_network_error_returns_none():
    def _boom(req):
        raise httpx.ConnectError("network down")

    async with _client_with(_boom) as client:
        assert await hh_client.check_vacancy_archived(client, "5") is None
