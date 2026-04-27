"""add salary_period to vacancies

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-03-27

"""
from typing import Union

from alembic import op
import sqlalchemy as sa

revision: str = "b2c3d4e5f6a7"
down_revision: Union[str, None] = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "vacancies",
        sa.Column("salary_period", sa.String(20), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("vacancies", "salary_period")
