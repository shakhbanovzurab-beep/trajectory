"""Add vacancy_interactions table for behavioral signals.

Revision ID: c9e1f3a5d7b4
Revises: a3b5c7d9e1f4

Fixes a broken revision graph: this file previously reused the same ID
as `a1b2c3d4e5f6_add_meeting_room_e2ee_secret` and branched off
`f2a3b4c5d6e7`, producing a cycle and duplicate-revision errors.
Now it sits after `a3b5c7d9e1f4_telegram_ingest_and_moderation` as a
single linear head.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c9e1f3a5d7b4"
down_revision: Union[str, Sequence[str], None] = "a3b5c7d9e1f4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "vacancy_interactions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("vacancy_id", sa.String(), nullable=False),
        sa.Column("action", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["vacancy_id"], ["vacancies.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_vi_user_id", "vacancy_interactions", ["user_id"])
    op.create_index("ix_vi_vacancy_id", "vacancy_interactions", ["vacancy_id"])
    op.create_index("ix_vi_user_action", "vacancy_interactions", ["user_id", "action"])
    op.create_index(
        "ix_vi_user_vacancy", "vacancy_interactions",
        ["user_id", "vacancy_id", "action"],
    )


def downgrade() -> None:
    op.drop_index("ix_vi_user_vacancy", table_name="vacancy_interactions")
    op.drop_index("ix_vi_user_action", table_name="vacancy_interactions")
    op.drop_index("ix_vi_vacancy_id", table_name="vacancy_interactions")
    op.drop_index("ix_vi_user_id", table_name="vacancy_interactions")
    op.drop_table("vacancy_interactions")
