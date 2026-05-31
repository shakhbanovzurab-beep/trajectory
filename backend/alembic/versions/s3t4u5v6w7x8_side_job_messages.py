"""side job messages — private chat table

Revision ID: s3t4u5v6w7x8
down_revision: r2s3t4u5v6w7
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID


revision = "s3t4u5v6w7x8"
down_revision = "r2s3t4u5v6w7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "side_job_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "side_job_id",
            UUID(as_uuid=False),
            sa.ForeignKey("side_jobs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "sender_id",
            sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("text", sa.Text(), nullable=True),
        sa.Column("file_url", sa.String(), nullable=True),
        sa.Column("file_name", sa.String(), nullable=True),
        sa.Column("file_size", sa.Integer(), nullable=True),
        sa.Column("file_content_type", sa.String(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index(
        "ix_side_job_messages_job", "side_job_messages", ["side_job_id", "id"]
    )


def downgrade() -> None:
    op.drop_index("ix_side_job_messages_job", table_name="side_job_messages")
    op.drop_table("side_job_messages")
