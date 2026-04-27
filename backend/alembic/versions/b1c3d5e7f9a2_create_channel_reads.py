"""create channel_reads table

Revision ID: b1c3d5e7f9a2
Revises: a7b9c1d3e5f7
Create Date: 2026-04-22
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "b1c3d5e7f9a2"
down_revision: Union[str, None] = "a7b9c1d3e5f7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "channel_reads",
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("channel_id", sa.Integer(), nullable=False),
        sa.Column("last_read_message_id", sa.Integer(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(),
            server_default=sa.func.now(),
            nullable=True,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["channel_id"], ["channels.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "channel_id"),
    )
    op.create_index("ix_channel_reads_user_id", "channel_reads", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_channel_reads_user_id", table_name="channel_reads")
    op.drop_table("channel_reads")
