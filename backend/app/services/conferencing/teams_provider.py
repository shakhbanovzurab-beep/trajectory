"""Microsoft Teams online meetings via Graph /me/onlineMeetings.

Requires the ``OnlineMeetings.ReadWrite`` delegated permission. Some tenants
lock this behind an Application Access Policy; the Phase 5 runbook covers
that. When the permission isn't granted, Graph returns 403 — we surface
that as a RuntimeError so the dispatcher can fall back to a Teams join link
embedded in a Calendar event instead.
"""

from __future__ import annotations

import httpx

from app.services.conferencing.base import (
    ConferencingProvider,
    MeetingArtifact,
    MeetingRequest,
)

_API = "https://graph.microsoft.com/v1.0"


class TeamsConferencingProvider(ConferencingProvider):
    provider_key = "teams"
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
            raise RuntimeError("Teams requires an OAuth access token")
        body = {
            "subject": request.topic[:250],
            "startDateTime": request.start_at.isoformat().replace("+00:00", "Z"),
            "endDateTime": request.end_at.isoformat().replace("+00:00", "Z"),
            "lobbyBypassSettings": {"scope": "organization"},
        }
        data = await self._request("POST", "/me/onlineMeetings", access_token, json=body)
        return MeetingArtifact(
            provider=self.provider_key,
            meeting_id=data["id"],
            join_url=data["joinWebUrl"],
            host_url=data.get("joinWebUrl"),
            password=(data.get("audioConferencing") or {}).get("conferenceId"),
            recording_policy=data.get("recordAutomatically"),
            extra={"join_information": data.get("joinInformation")},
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
            f"/me/onlineMeetings/{meeting_id}",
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
        raise RuntimeError(f"Teams {method} {path} {resp.status_code}: {resp.text[:200]}")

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
