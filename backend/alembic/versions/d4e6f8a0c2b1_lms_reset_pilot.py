"""Reset old pilot course so new step_type set can be seeded from scratch.

Revision ID: d4e6f8a0c2b1
Revises: c3d5e7f9a1b2
Create Date: 2026-04-22
"""
from typing import Sequence, Union

from alembic import op

revision: str = "d4e6f8a0c2b1"
down_revision: Union[str, None] = "c3d5e7f9a1b2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Drop only old pilot content. Enrollments and progress cascade via FK.
    op.execute("DELETE FROM lms_courses WHERE slug IN ('timeseries-intro', 'recsys-practice')")


def downgrade() -> None:
    # No-op: seed data is re-created by the admin seed endpoint.
    pass
