"""LMS review comments: per-cell anchor for notebook submissions.

Adds `cell_index` (nullable int) so mentors can pin a comment to a specific
notebook cell; legacy inline-line comments keep `file_path`/`line_number`.

Revision ID: e5f7a9b1c3d2
Revises: d4e6f8a0c2b1
Create Date: 2026-04-23
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e5f7a9b1c3d2"
down_revision: Union[str, None] = "d4e6f8a0c2b1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "lms_review_comments",
        sa.Column("cell_index", sa.Integer(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("lms_review_comments", "cell_index")
