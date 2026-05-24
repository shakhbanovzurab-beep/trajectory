"""Side-jobs workflow v2: primary card auto-driver, overdue handling, student archive, sanctions."""

from __future__ import annotations

from alembic import op


revision = "q1r2s3t4u5v6"
down_revision = "p0q1r2s3t4u5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE side_job_cards
            ADD COLUMN IF NOT EXISTS is_primary  BOOLEAN NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS assignee_id TEXT    NULL REFERENCES users(id) ON DELETE CASCADE
    """)
    op.execute("""
        ALTER TABLE side_jobs
            ADD COLUMN IF NOT EXISTS overdue_at          TIMESTAMPTZ NULL,
            ADD COLUMN IF NOT EXISTS late_breach_count   INTEGER     NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS student_archived_at TIMESTAMPTZ NULL
    """)
    op.execute("""
        ALTER TABLE users
            ADD COLUMN IF NOT EXISTS late_breach_total       INTEGER     NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS side_jobs_blocked_until TIMESTAMPTZ NULL
    """)
    op.execute("""
        CREATE UNIQUE INDEX IF NOT EXISTS ix_side_job_cards_primary
            ON side_job_cards (side_job_id, COALESCE(assignee_id, ''))
            WHERE is_primary
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_side_job_cards_assignee
            ON side_job_cards (assignee_id)
            WHERE is_primary
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_side_jobs_overdue
            ON side_jobs (overdue_at)
            WHERE overdue_at IS NOT NULL
    """)


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_side_jobs_overdue")
    op.execute("DROP INDEX IF EXISTS ix_side_job_cards_assignee")
    op.execute("DROP INDEX IF EXISTS ix_side_job_cards_primary")
    op.execute("""
        ALTER TABLE users
            DROP COLUMN IF EXISTS side_jobs_blocked_until,
            DROP COLUMN IF EXISTS late_breach_total
    """)
    op.execute("""
        ALTER TABLE side_jobs
            DROP COLUMN IF EXISTS student_archived_at,
            DROP COLUMN IF EXISTS late_breach_count,
            DROP COLUMN IF EXISTS overdue_at
    """)
    op.execute("""
        ALTER TABLE side_job_cards
            DROP COLUMN IF EXISTS assignee_id,
            DROP COLUMN IF EXISTS is_primary
    """)
