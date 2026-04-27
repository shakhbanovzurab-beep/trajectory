"""Microsoft Graph notification parser — validates envelope extraction."""

from __future__ import annotations

import json

import pytest

from app.services.calendar.microsoft_calendar import MicrosoftCalendarProvider


def test_parse_notification_extracts_subscription_id_and_change_type():
    provider = MicrosoftCalendarProvider()
    body = json.dumps({
        "value": [{
            "subscriptionId": "sub-xyz",
            "resource": "me/calendars/abc/events",
            "subscriptionExpirationDateTime": "2026-04-25T12:00:00Z",
            "changeType": "updated",
            "clientState": "secret-state",
        }],
    }).encode("utf-8")
    envelope = provider.parse_notification(headers={}, body=body)
    assert envelope.channel_id == "sub-xyz"
    assert envelope.resource_state == "updated"
    assert envelope.msg_id  # opaque — just check truthy


def test_parse_notification_missing_value_raises():
    provider = MicrosoftCalendarProvider()
    with pytest.raises(ValueError, match="missing"):
        provider.parse_notification(headers={}, body=b"{}")
