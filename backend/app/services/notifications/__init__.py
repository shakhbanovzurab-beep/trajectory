"""Unified notification fan-out (Slack, Mattermost, Telegram, email).

``dispatcher.dispatch(event_type, context)`` looks up the company's
configured channels, renders the Jinja template for each, and fans work
out to ARQ so failures in one channel don't block the others.
"""
