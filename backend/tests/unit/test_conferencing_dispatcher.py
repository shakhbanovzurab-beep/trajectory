"""Conferencing dispatcher fallback chain: override → employer default → LiveKit."""

from __future__ import annotations

from dataclasses import dataclass

import pytest

from app.services import conferencing_dispatcher


@dataclass
class _FakeProvider:
    provider_key: str
    requires_oauth: bool = False
    fail: bool = False

    async def create_meeting(self, *, request, access_token=None):
        if self.fail:
            raise RuntimeError(f"{self.provider_key} down")
        from app.services.conferencing.base import MeetingArtifact
        return MeetingArtifact(
            provider=self.provider_key,
            meeting_id=f"{self.provider_key}-id",
            join_url=f"https://{self.provider_key}.ex/join",
            host_url=None,
            password=None,
            recording_policy=None,
        )

    async def cancel_meeting(self, *, meeting_id, access_token=None):
        return None


class _FakeDb:
    """Minimal async session stand-in — only needs ``execute`` for lookups."""

    async def execute(self, *args, **kwargs):  # noqa: D401 — dummy
        class _Result:
            def scalar_one_or_none(self):
                return None
        return _Result()


@pytest.fixture
def reset_providers(monkeypatch: pytest.MonkeyPatch):
    originals = dict(conferencing_dispatcher._PROVIDERS)
    yield
    conferencing_dispatcher._PROVIDERS = originals


async def test_preferred_provider_wins(reset_providers, monkeypatch):
    monkeypatch.setitem(
        conferencing_dispatcher._PROVIDERS, "zoom", _FakeProvider("zoom"),
    )
    monkeypatch.setitem(
        conferencing_dispatcher._PROVIDERS, "livekit", _FakeProvider("livekit"),
    )
    from app.services.conferencing.base import MeetingRequest
    from datetime import datetime, timedelta, timezone
    start = datetime.now(timezone.utc)
    artifact = await conferencing_dispatcher.create_meeting(
        _FakeDb(),
        user_id="u",
        preferred="zoom",
        employer_default=None,
        request=MeetingRequest(
            topic="t", start_at=start, end_at=start + timedelta(minutes=30), host_email=None,
        ),
    )
    assert artifact.provider == "zoom"


async def test_falls_back_to_livekit_on_failure(reset_providers, monkeypatch):
    monkeypatch.setitem(
        conferencing_dispatcher._PROVIDERS,
        "zoom",
        _FakeProvider("zoom", fail=True),
    )
    monkeypatch.setitem(
        conferencing_dispatcher._PROVIDERS, "livekit", _FakeProvider("livekit"),
    )
    from app.services.conferencing.base import MeetingRequest
    from datetime import datetime, timedelta, timezone
    start = datetime.now(timezone.utc)
    artifact = await conferencing_dispatcher.create_meeting(
        _FakeDb(),
        user_id="u",
        preferred="zoom",
        employer_default=None,
        request=MeetingRequest(
            topic="t", start_at=start, end_at=start + timedelta(minutes=30), host_email=None,
        ),
    )
    assert artifact.provider == "livekit"


async def test_oauth_required_without_account_skips(reset_providers, monkeypatch):
    monkeypatch.setitem(
        conferencing_dispatcher._PROVIDERS,
        "zoom",
        _FakeProvider("zoom", requires_oauth=True),
    )
    monkeypatch.setitem(
        conferencing_dispatcher._PROVIDERS, "livekit", _FakeProvider("livekit"),
    )
    from app.services.conferencing.base import MeetingRequest
    from datetime import datetime, timedelta, timezone
    start = datetime.now(timezone.utc)
    artifact = await conferencing_dispatcher.create_meeting(
        _FakeDb(),
        user_id="u",
        preferred="zoom",
        employer_default=None,
        request=MeetingRequest(
            topic="t", start_at=start, end_at=start + timedelta(minutes=30), host_email=None,
        ),
    )
    assert artifact.provider == "livekit"


def test_resolution_chain_dedup():
    chain = conferencing_dispatcher._resolution_chain("zoom", "zoom")
    assert chain == ("zoom", "livekit")
    chain = conferencing_dispatcher._resolution_chain(None, None)
    assert chain == ("livekit",)
