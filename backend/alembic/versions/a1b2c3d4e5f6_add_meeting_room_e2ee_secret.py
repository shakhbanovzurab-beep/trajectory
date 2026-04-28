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
    # meeting_rooms is created by db_init (CALENDAR_DDL), not alembic.
    # Skip if the table doesn't exist yet on a fresh DB.
    bind = op.get_bind()
    has_table = bind.execute(
        sa.text("SELECT to_regclass('public.meeting_rooms')")
    ).scalar()
    if has_table is None:
        return
    op.execute(
        "ALTER TABLE meeting_rooms ADD COLUMN IF NOT EXISTS e2ee_secret VARCHAR(64)"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE meeting_rooms DROP COLUMN IF EXISTS e2ee_secret")
