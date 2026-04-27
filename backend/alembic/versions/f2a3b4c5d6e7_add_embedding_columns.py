"""add embedding columns for pgvector semantic search

Revision ID: f2a3b4c5d6e7
Revises: e1f2a3b4c5d6
Create Date: 2026-04-05
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "f2a3b4c5d6e7"
down_revision: Union[str, None] = "e1f2a3b4c5d6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    op.add_column("vacancies", sa.Column("embedding", sa.LargeBinary(), nullable=True))
    op.add_column("users", sa.Column("embedding", sa.LargeBinary(), nullable=True))
    # Replace generic binary with pgvector type
    op.execute("ALTER TABLE vacancies ALTER COLUMN embedding TYPE vector(384) USING embedding::vector(384)")
    op.execute("ALTER TABLE users ALTER COLUMN embedding TYPE vector(384) USING embedding::vector(384)")


def downgrade() -> None:
    op.drop_column("users", "embedding")
    op.drop_column("vacancies", "embedding")
