"""Calendar sync engine tables + CalendarEvent extensions.

Revision ID: f3c4d5e6f7a8
Revises: f2b3c4d5e6f7

Adds the sync-engine substrate (Phase 3):
    calendar_sync_state         — per-integration sync bookmarks
    external_event_mapping      — Trajectory ↔ external event join
    calendar_watch_channels     — active push subscriptions
    calendar_sync_notifications — idempotency dedup for inbound webhooks

Extends calendar_events with:
    external_source             — origin tag for imported events
    parent_event_id             — recurrence override link (self-ref)
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f3c4d5e6f7a8"
down_revision: Union[str, Sequence[str], None] = "f2b3c4d5e6f7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    _extend_calendar_events()
    _create_calendar_sync_state()
    _create_external_event_mapping()
    _create_calendar_watch_channels()
    _create_calendar_sync_notifications()


def downgrade() -> None:
    op.drop_table("calendar_sync_notifications")
    op.drop_table("calendar_watch_channels")
    op.drop_table("external_event_mapping")
    op.drop_table("calendar_sync_state")
    op.drop_column("calendar_events", "parent_event_id")
    op.drop_column("calendar_events", "external_source")


def _extend_calendar_events() -> None:
    op.add_column(
        "calendar_events",
        sa.Column("external_source", sa.String(30), nullable=True),
    )
    op.add_column(
        "calendar_events",
        sa.Column(
            "parent_event_id",
            sa.Integer(),
            sa.ForeignKey("calendar_events.id", ondelete="CASCADE"),
            nullable=True,
        ),
    )


def _create_calendar_sync_state() -> None:
    op.create_table(
        "calendar_sync_state",
        sa.Column("integration_id", sa.Integer(), primary_key=True),
        sa.Column("sync_token", sa.Text(), nullable=True),
        sa.Column("delta_link", sa.Text(), nullable=True),
        sa.Column("ctag", sa.String(255), nullable=True),
        sa.Column("last_full_sync_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_incremental_sync_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column(
            "consecutive_failures",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("backoff_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )


def _create_external_event_mapping() -> None:
    op.create_table(
        "external_event_mapping",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=False), primary_key=True),
        sa.Column("integration_id", sa.Integer(), nullable=False),
        sa.Column("trajectory_event_id", sa.Integer(), nullable=False),
        sa.Column("external_event_id", sa.String(255), nullable=False),
        sa.Column("external_etag", sa.String(255), nullable=True),
        sa.Column("external_ical_uid", sa.String(500), nullable=True),
        sa.Column("external_html_link", sa.Text(), nullable=True),
        sa.Column(
            "direction",
            sa.String(10),
            nullable=False,
            server_default=sa.text("'bidirectional'"),
        ),
        sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["trajectory_event_id"], ["calendar_events.id"], ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "integration_id",
            "external_event_id",
            name="uq_external_event_mapping_integration_external",
        ),
    )
    op.create_index(
        "ix_external_event_mapping_trajectory", "external_event_mapping", ["trajectory_event_id"],
    )
    op.create_index(
        "ix_external_event_mapping_integration",
        "external_event_mapping",
        ["integration_id"],
    )
    op.create_index(
        "ix_external_event_mapping_ical_uid",
        "external_event_mapping",
        ["external_ical_uid"],
    )


def _create_calendar_watch_channels() -> None:
    op.create_table(
        "calendar_watch_channels",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=False), primary_key=True),
        sa.Column("integration_id", sa.Integer(), nullable=False),
        sa.Column("provider", sa.String(30), nullable=False),
        sa.Column("channel_id", sa.String(128), nullable=False, unique=True),
        sa.Column("resource_id", sa.String(255), nullable=True),
        sa.Column("expiration", sa.DateTime(timezone=True), nullable=False),
        sa.Column("client_state", sa.String(128), nullable=False),
        sa.Column("webhook_secret_enc", sa.LargeBinary(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_index(
        "ix_calendar_watch_channels_integration",
        "calendar_watch_channels",
        ["integration_id"],
    )
    op.create_index(
        "ix_calendar_watch_channels_expiration",
        "calendar_watch_channels",
        ["expiration"],
    )


def _create_calendar_sync_notifications() -> None:
    op.create_table(
        "calendar_sync_notifications",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("channel_id", sa.String(128), nullable=False),
        sa.Column("resource_state", sa.String(32), nullable=True),
        sa.Column("msg_id", sa.String(128), nullable=False),
        sa.Column(
            "received_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.UniqueConstraint(
            "channel_id", "msg_id", name="uq_calendar_sync_notification_dedup",
        ),
    )
