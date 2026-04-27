"""add visible_only_to_user_id to channel_messages

Revision ID: b9d1e3f5a7c8
Revises: b5c7d9e1f3a4
Create Date: 2026-04-22
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "b9d1e3f5a7c8"
down_revision: Union[str, None] = "b5c7d9e1f3a4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "channel_messages",
        sa.Column("visible_only_to_user_id", sa.String(), nullable=True),
    )
    op.create_index(
        "ix_channel_messages_visible_only",
        "channel_messages",
        ["channel_id", "visible_only_to_user_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_channel_messages_visible_only", table_name="channel_messages")
    op.drop_column("channel_messages", "visible_only_to_user_id")
