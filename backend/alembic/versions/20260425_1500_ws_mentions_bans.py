"""Add mentions JSON to channel/direct messages and channel_bans table.

Revision ID: 20260425_1500
Revises: 20260425_1300
Create Date: 2026-04-25 15:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20260425_1500"
down_revision: str | Sequence[str] | None = "20260425_1300"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "channel_messages",
        sa.Column(
            "mentions",
            sa.JSON(),
            nullable=False,
            server_default=sa.text("'[]'::json"),
        ),
    )
    op.add_column(
        "direct_messages",
        sa.Column(
            "mentions",
            sa.JSON(),
            nullable=False,
            server_default=sa.text("'[]'::json"),
        ),
    )

    op.create_table(
        "channel_bans",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "channel_id",
            sa.Integer(),
            sa.ForeignKey("channels.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "banned_by",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reason", sa.String(255), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("channel_id", "user_id", name="uq_channel_ban"),
    )
    op.create_index("ix_channel_bans_channel", "channel_bans", ["channel_id"])
    op.create_index("ix_channel_bans_user", "channel_bans", ["user_id"])


def downgrade() -> None:
    op.drop_table("channel_bans")
    op.drop_column("direct_messages", "mentions")
    op.drop_column("channel_messages", "mentions")
