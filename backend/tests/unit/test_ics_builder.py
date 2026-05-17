"""ICS (RFC 5545) output — REQUEST / CANCEL methods, stable UID, attendees."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.services.email.ics_builder import IcsRequest, build_cancel, build_invite


def _req() -> IcsRequest:
    start = datetime(2026, 5, 1, 10, tzinfo=timezone.utc)
    return IcsRequest(
        uid="interview-42@x-trajectory.ru",
        title="DS interview",
        description="Join via https://ex.com/meet",
        location="https://ex.com/meet",
        start_at=start,
        end_at=start + timedelta(hours=1),
        organizer_email="hr@acme.ru",
        attendees=("candidate@ex.com",),
    )


def test_invite_has_request_method_and_stable_uid():
    att = build_invite(_req())
    data = att.data.decode()
    assert "METHOD:REQUEST" in data
    assert "UID:interview-42@x-trajectory.ru" in data
    assert "candidate@ex.com" in data
    assert "STATUS:CONFIRMED" in data
    assert att.filename == "invite.ics"


def test_cancel_has_cancel_method_and_cancelled_status():
    att = build_cancel(_req())
    data = att.data.decode()
    assert "METHOD:CANCEL" in data
    assert "STATUS:CANCELLED" in data
    assert att.filename == "cancel.ics"


def test_naive_datetime_is_normalized_to_utc():
    req = IcsRequest(
        uid="x@x-trajectory.ru",
        title="t",
        description="",
        location=None,
        start_at=datetime(2026, 5, 1, 10),  # naive
        end_at=datetime(2026, 5, 1, 11),
        organizer_email=None,
    )
    att = build_invite(req)
    # icalendar emits DTSTART with UTC when tz-aware, and floating local time
    # otherwise. After our normalization we expect the Z suffix.
    assert "DTSTART:20260501T100000Z" in att.data.decode()
