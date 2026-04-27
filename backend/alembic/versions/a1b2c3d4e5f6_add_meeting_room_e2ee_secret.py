"""add_meeting_room_e2ee_secret

Revision ID: a1b2c3d4e5f6
Revises: d7a1b3c5e8f2
Create Date: 2026-03-26 12:00:00.000000

"""
from typing import Union

from alembic import op
import sqlalchemy as sa

revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, None] = "d7a1b3c5e8f2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "meeting_rooms",
        sa.Column("e2ee_secret", sa.String(64), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("meeting_rooms", "e2ee_secret")
