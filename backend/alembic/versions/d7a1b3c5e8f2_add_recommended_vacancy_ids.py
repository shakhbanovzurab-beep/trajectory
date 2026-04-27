"""add recommended_vacancy_ids to users

Revision ID: d7a1b3c5e8f2
Revises: c5f8a2b3d4e1
Create Date: 2026-03-11
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "d7a1b3c5e8f2"
down_revision: Union[str, None] = "c5f8a2b3d4e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("recommended_vacancy_ids", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "recommended_vacancy_ids")
