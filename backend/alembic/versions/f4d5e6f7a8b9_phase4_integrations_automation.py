"""Phase 4 — conferencing artifacts, notification channels, reminder state.

Revision ID: f4d5e6f7a8b9
Revises: f3c4d5e6f7a8

- ``notification_channels`` + ``notification_routes`` power the fan-out
  dispatcher; channel configs are encrypted.
- ``interview_invitations`` gains the workflow v2 columns the orchestrator
  writes (calendar link, video link, reminder state, cancel audit).
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f4d5e6f7a8b9"
down_revision: Union[str, Sequence[str], None] = "f3c4d5e6f7a8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    _create_notification_channels()
    _create_notification_routes()
    _extend_interview_invitations()


def downgrade() -> None:
    for column in (
        "cancelled_reason",
        "cancelled_at",
        "reminder_state",
        "email_message_id",
        "video_host_url",
        "video_join_url",
        "video_meeting_id",
        "video_provider",
        "calendar_event_id",
    ):
        op.drop_column("interview_invitations", column)
    op.drop_index("ix_notification_routes_event", table_name="notification_routes")
    op.drop_index("ix_notification_routes_company", table_name="notification_routes")
    op.drop_table("notification_routes")
    op.drop_index("ix_notification_channels_company", table_name="notification_channels")
    op.drop_table("notification_channels")


def _create_notification_channels() -> None:
    op.create_table(
        "notification_channels",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=False), primary_key=True),
        sa.Column("company_id", sa.Integer(), nullable=False),
        sa.Column("channel_type", sa.String(20), nullable=False),
        sa.Column("display_name", sa.String(200), nullable=True),
        sa.Column("config_enc", sa.LargeBinary(), nullable=True),
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_index(
        "ix_notification_channels_company",
        "notification_channels",
        ["company_id"],
    )


def _create_notification_routes() -> None:
    op.create_table(
        "notification_routes",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=False), primary_key=True),
        sa.Column("company_id", sa.Integer(), nullable=False),
        sa.Column("event_type", sa.String(64), nullable=False),
        sa.Column(
            "channel_id",
            sa.dialects.postgresql.UUID(as_uuid=False),
            nullable=False,
        ),
        sa.Column("template_override", sa.String(100), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["channel_id"], ["notification_channels.id"], ondelete="CASCADE",
        ),
    )
    op.create_index(
        "ix_notification_routes_company", "notification_routes", ["company_id"],
    )
    op.create_index(
        "ix_notification_routes_event", "notification_routes", ["event_type"],
    )


def _extend_interview_invitations() -> None:
    op.add_column(
        "interview_invitations",
        sa.Column(
            "calendar_event_id",
            sa.Integer(),
            sa.ForeignKey("calendar_events.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "interview_invitations",
        sa.Column("video_provider", sa.String(30), nullable=True),
    )
    op.add_column(
        "interview_invitations",
        sa.Column("video_meeting_id", sa.String(255), nullable=True),
    )
    op.add_column(
        "interview_invitations",
        sa.Column("video_join_url", sa.Text(), nullable=True),
    )
    op.add_column(
        "interview_invitations",
        sa.Column("video_host_url", sa.Text(), nullable=True),
    )
    op.add_column(
        "interview_invitations",
        sa.Column("email_message_id", sa.String(255), nullable=True),
    )
    op.add_column(
        "interview_invitations",
        sa.Column("reminder_state", sa.String(20), nullable=True),
    )
    op.add_column(
        "interview_invitations",
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "interview_invitations",
        sa.Column("cancelled_reason", sa.Text(), nullable=True),
    )
