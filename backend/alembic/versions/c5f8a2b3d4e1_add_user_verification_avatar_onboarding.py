"""add_user_verification_avatar_onboarding

Revision ID: c5f8a2b3d4e1
Revises: 38d4a499634b
Create Date: 2026-03-11 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'c5f8a2b3d4e1'
down_revision: Union[str, None] = '38d4a499634b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('is_verified', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('users', sa.Column('verification_code', sa.String(), nullable=True))
    op.add_column('users', sa.Column('avatar_url', sa.String(), nullable=True))
    op.add_column('users', sa.Column('onboarding', sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'onboarding')
    op.drop_column('users', 'avatar_url')
    op.drop_column('users', 'verification_code')
    op.drop_column('users', 'is_verified')
