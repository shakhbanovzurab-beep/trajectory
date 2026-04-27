"""add short_url to employer_files

Revision ID: e1f2a3b4c5d6
Revises: d7a1b3c5e8f2
Create Date: 2026-03-31
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "e1f2a3b4c5d6"
down_revision: Union[str, None] = "b2c3d4e5f6a7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "employer_files",
        sa.Column("short_url", sa.String(512), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("employer_files", "short_url")
