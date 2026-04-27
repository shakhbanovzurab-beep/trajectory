"""LMS notes: user-authored highlights saved from course content.

Revision ID: c3d5e7f9a1b2
Revises: a2b4c6d8e0f1
Create Date: 2026-04-22
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c3d5e7f9a1b2"
down_revision: Union[str, None] = "a2b4c6d8e0f1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "lms_notes",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "course_id", sa.Integer(),
            sa.ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "step_id", sa.Integer(),
            sa.ForeignKey("lms_steps.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("context", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
    )
    op.create_index("ix_lms_notes_user_id", "lms_notes", ["user_id"])
    op.create_index("ix_lms_notes_course_id", "lms_notes", ["course_id"])
    op.create_index("ix_lms_notes_created_at", "lms_notes", ["created_at"])


def downgrade() -> None:
    op.drop_table("lms_notes")
