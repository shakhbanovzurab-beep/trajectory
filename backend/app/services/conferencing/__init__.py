"""Conferencing provider adapters (LiveKit, Zoom, Google Meet, Teams, Telemost).

Each provider mints a meeting artifact (join URL, host URL, meeting id).
``conferencing_dispatcher`` picks one per interview using: per-interview
override → employer default → LiveKit fallback.
"""
