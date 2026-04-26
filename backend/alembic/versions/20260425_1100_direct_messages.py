"""Add direct_threads + direct_messages tables.

Revision ID: 20260425_1100
Revises: 20260425_0900
Create Date: 2026-04-25 11:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20260425_1100"
down_revision: str | Sequence[str] | None = "20260425_0900"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "direct_threads",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_a_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_b_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "application_id",
            sa.Integer(),
            sa.ForeignKey("applications.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("user_a_id", "user_b_id", name="uq_thread_pair"),
        sa.CheckConstraint("user_a_id < user_b_id", name="ck_thread_pair_ordered"),
    )
    op.create_index("ix_direct_threads_user_a", "direct_threads", ["user_a_id"])
    op.create_index("ix_direct_threads_user_b", "direct_threads", ["user_b_id"])
    op.create_index("ix_direct_threads_last_msg", "direct_threads", ["last_message_at"])

    op.create_table(
        "direct_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "thread_id",
            sa.Integer(),
            sa.ForeignKey("direct_threads.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "sender_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_direct_messages_thread", "direct_messages", ["thread_id"])
    op.create_index("ix_direct_messages_sender", "direct_messages", ["sender_id"])
    op.create_index("ix_direct_messages_unread", "direct_messages", ["is_read"])


def downgrade() -> None:
    op.drop_table("direct_messages")
    op.drop_table("direct_threads")
