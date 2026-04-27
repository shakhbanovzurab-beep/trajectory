"""initial tables

Revision ID: 541e87e27e0c
Revises:
Create Date: 2026-03-10 19:39:03.770849

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '541e87e27e0c'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('skill_relationships',
    sa.Column('skill_a', sa.String(), nullable=False),
    sa.Column('skill_b', sa.String(), nullable=False),
    sa.Column('co_occurrence_count', sa.Integer(), nullable=False),
    sa.PrimaryKeyConstraint('skill_a', 'skill_b')
    )
    op.create_table('vacancies',
    sa.Column('id', sa.String(), nullable=False),
    sa.Column('title', sa.String(), nullable=False),
    sa.Column('company', sa.String(), nullable=False),
    sa.Column('salary_from', sa.Integer(), nullable=True),
    sa.Column('salary_to', sa.Integer(), nullable=True),
    sa.Column('salary_currency', sa.String(length=10), nullable=True),
    sa.Column('salary_gross', sa.Boolean(), nullable=True),
    sa.Column('experience', sa.String(length=50), nullable=False),
    sa.Column('key_skills', sa.JSON(), nullable=False),
    sa.Column('description', sa.Text(), nullable=True),
    sa.Column('area', sa.String(), nullable=False),
    sa.Column('published_at', sa.DateTime(), nullable=False),
    sa.Column('url', sa.String(), nullable=False),
    sa.Column('direction', sa.String(length=100), nullable=False),
    sa.Column('archived', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.Column('updated_at', sa.DateTime(), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('vacancies')
    op.drop_table('skill_relationships')
