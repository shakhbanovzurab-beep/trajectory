"""Yandex Telemost (360 Business) adapter.

Telemost's public API is part of Yandex 360 Admin API; access is only granted
to Y360 Business tenants. The OAuth token comes from ``oauth_accounts`` under
the ``yandex`` provider (with 360-scope consent). When the tenant isn't on
Y360 Business, the API returns 403 — dispatcher falls back to Meet/Zoom.
"""

from __future__ import annotations

import httpx

from app.services.conferencing.base import (
    ConferencingProvider,
    MeetingArtifact,
    MeetingRequest,
)

_API = "https://cloud-api.yandex.net/v1/telemost-api/conferences"


class TelemostConferencingProvider(ConferencingProvider):
    provider_key = "telemost"
    requires_oauth = True

    def __init__(self, http: httpx.AsyncClient | None = None) -> None:
        self._http = http

    async def create_meeting(
        self,
        *,
        request: MeetingRequest,
        access_token: str | None = None,
    ) -> MeetingArtifact:
        if not access_token:
            raise RuntimeError("Telemost requires an OAuth access token")
        body = {
            "access_level": "PUBLIC",
            "waiting_room_level": "PUBLIC",
            "subject": request.topic[:200],
        }
        async with self._client() as http:
            resp = await http.post(
                _API,
                json=body,
                headers={"Authorization": f"OAuth {access_token}"},
            )
        if resp.status_code not in (200, 201):
            raise RuntimeError(f"Telemost {resp.status_code}: {resp.text[:200]}")
        data = resp.json()
        return MeetingArtifact(
            provider=self.provider_key,
            meeting_id=data.get("id") or data.get("conference_id") or "",
            join_url=data.get("join_url", ""),
            host_url=data.get("host_join_url") or data.get("join_url"),
            password=None,
            recording_policy=None,
            extra=data,
        )

    async def cancel_meeting(
        self,
        *,
        meeting_id: str,
        access_token: str | None = None,
    ) -> None:
        if not access_token or not meeting_id:
            return
        async with self._client() as http:
            await http.delete(
                f"{_API}/{meeting_id}",
                headers={"Authorization": f"OAuth {access_token}"},
            )

    def _client(self) -> httpx.AsyncClient:
        if self._http is not None:
            return _NullCloser(self._http)
        return httpx.AsyncClient(timeout=20)


class _NullCloser:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def __aenter__(self) -> httpx.AsyncClient:
        return self._http

    async def __aexit__(self, *exc: object) -> None:
        return None
