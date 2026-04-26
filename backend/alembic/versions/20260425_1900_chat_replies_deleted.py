"""Direct-replies + soft-delete для DM и channel-сообщений.

Revision ID: 20260425_1900
Revises: 20260425_1700
Create Date: 2026-04-25 19:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20260425_1900"
down_revision: str | Sequence[str] | None = "20260425_1700"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "direct_messages",
        sa.Column(
            "reply_to_id",
            sa.Integer(),
            sa.ForeignKey("direct_messages.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "direct_messages",
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "channel_messages",
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("channel_messages", "deleted_at")
    op.drop_column("direct_messages", "deleted_at")
    op.drop_column("direct_messages", "reply_to_id")
