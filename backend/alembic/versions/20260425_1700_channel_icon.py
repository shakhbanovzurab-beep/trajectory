"""Add icon column to channels.

Revision ID: 20260425_1700
Revises: 20260425_1500
Create Date: 2026-04-25 17:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20260425_1700"
down_revision: str | Sequence[str] | None = "20260425_1500"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "channels",
        sa.Column("icon", sa.String(32), nullable=False, server_default="hash"),
    )


def downgrade() -> None:
    op.drop_column("channels", "icon")
