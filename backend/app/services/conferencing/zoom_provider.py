"""Zoom meetings via the v2 REST API.

Zoom offers two OAuth styles:
- Server-to-Server (S2S) OAuth: account-level token, best for internal tools.
- User OAuth: per-user consent — used when the employer wants meetings to
  appear under their personal Zoom account.

We hold the access token in ``oauth_accounts`` (provider=``zoom``) and let
``oauth_service`` handle refresh. This adapter just calls the Zoom API.
"""

from __future__ import annotations

import httpx

from app.services.conferencing.base import (
    ConferencingProvider,
    MeetingArtifact,
    MeetingRequest,
)

_API = "https://api.zoom.us/v2"


class ZoomConferencingProvider(ConferencingProvider):
    provider_key = "zoom"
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
            raise RuntimeError("Zoom requires an OAuth access token")
        body = {
            "topic": request.topic[:200],
            "type": 2,  # scheduled
            "start_time": request.start_at.isoformat().replace("+00:00", "Z"),
            "duration": max(
                1, int((request.end_at - request.start_at).total_seconds() // 60),
            ),
            "timezone": "UTC",
            "settings": {
                "join_before_host": False,
                "waiting_room": True,
                "mute_upon_entry": True,
            },
        }
        data = await self._request("POST", "/users/me/meetings", access_token, json=body)
        return MeetingArtifact(
            provider=self.provider_key,
            meeting_id=str(data["id"]),
            join_url=data["join_url"],
            host_url=data.get("start_url"),
            password=data.get("password"),
            recording_policy=data.get("settings", {}).get("auto_recording"),
            extra={"uuid": data.get("uuid")},
        )

    async def cancel_meeting(
        self,
        *,
        meeting_id: str,
        access_token: str | None = None,
    ) -> None:
        if not access_token:
            return
        await self._request(
            "DELETE",
            f"/meetings/{meeting_id}",
            access_token,
            expected=(204, 404),
        )

    async def _request(
        self,
        method: str,
        path: str,
        access_token: str,
        *,
        json: dict | None = None,
        expected: tuple[int, ...] = (200, 201),
    ) -> dict:
        async with self._client() as http:
            resp = await http.request(
                method,
                f"{_API}{path}",
                json=json,
                headers={"Authorization": f"Bearer {access_token}"},
            )
        if resp.status_code in expected:
            if resp.status_code in (204, 404) or not resp.content:
                return {}
            return resp.json()
        raise RuntimeError(f"Zoom {method} {path} {resp.status_code}: {resp.text[:200]}")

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
