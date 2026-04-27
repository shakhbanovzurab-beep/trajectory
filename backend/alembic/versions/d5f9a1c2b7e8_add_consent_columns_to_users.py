"""Add consent timestamp and version columns to users.

Revision ID: d5f9a1c2b7e8
Revises: e4a7b9c2d8f3

Stores the last accepted version of each legal document per user for
152-FZ compliance. Null for pre-existing users (acceptance not required
retroactively; see /legal/* for canonical document texts).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d5f9a1c2b7e8"
down_revision: Union[str, Sequence[str], None] = "e4a7b9c2d8f3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


_COLUMNS = [
    ("terms_accepted_at", sa.DateTime(timezone=True), True),
    ("terms_version", sa.String(32), True),
    ("privacy_accepted_at", sa.DateTime(timezone=True), True),
    ("privacy_version", sa.String(32), True),
    ("pd_consent_accepted_at", sa.DateTime(timezone=True), True),
    ("pd_consent_version", sa.String(32), True),
    ("marketing_consent_accepted_at", sa.DateTime(timezone=True), True),
    ("marketing_consent_version", sa.String(32), True),
]


def upgrade() -> None:
    for name, col_type, nullable in _COLUMNS:
        op.add_column("users", sa.Column(name, col_type, nullable=nullable))


def downgrade() -> None:
    for name, _, _ in reversed(_COLUMNS):
        op.drop_column("users", name)
