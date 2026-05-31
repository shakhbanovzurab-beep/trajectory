"""company members — multi-HR team access

Revision ID: t4u5v6w7x8y9
down_revision: s3t4u5v6w7x8
"""
from alembic import op
import sqlalchemy as sa


revision = "t4u5v6w7x8y9"
down_revision = "s3t4u5v6w7x8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "company_members",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "owner_id", sa.String(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column(
            "user_id", sa.String(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True
        ),
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("role", sa.String(length=10), nullable=False, server_default="hr"),
        sa.Column("status", sa.String(length=10), nullable=False, server_default="invited"),
        sa.Column(
            "invited_by", sa.String(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("owner_id", "email", name="uq_company_member_email"),
    )
    op.create_index("ix_company_members_owner", "company_members", ["owner_id"])
    op.create_index("ix_company_members_user", "company_members", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_company_members_user", table_name="company_members")
    op.drop_index("ix_company_members_owner", table_name="company_members")
    op.drop_table("company_members")
