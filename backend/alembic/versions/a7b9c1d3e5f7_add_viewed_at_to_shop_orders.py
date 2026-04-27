"""add viewed_at to shop_orders

Revision ID: a7b9c1d3e5f7
Revises: e7b3c5d9f1a2
Create Date: 2026-04-22
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "a7b9c1d3e5f7"
down_revision: Union[str, None] = "e7b3c5d9f1a2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "shop_orders",
        sa.Column("viewed_at", sa.DateTime(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("shop_orders", "viewed_at")
