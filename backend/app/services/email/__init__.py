"""Transactional email providers + ICS invite builder.

Default provider: Mailgun (EU region). Fallback: SMTP via existing settings
so a fresh deployment works without additional config. The picker looks at
``settings.email_provider`` and degrades gracefully.
"""
