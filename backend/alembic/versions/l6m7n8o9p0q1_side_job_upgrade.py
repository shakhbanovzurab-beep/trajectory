"""Side-job upgrade: broadcast mode, group members, disputes, reputation view

Adds job_type + broadcast_config to side_jobs, creates side_job_applications,
side_job_group_members and side_job_disputes tables, and a user_reputation view.
"""

from __future__ import annotations

from alembic import op


revision = "l6m7n8o9p0q1"
down_revision = "k5l6m7n8o0p1"
branch_labels = None
depends_on = None

_ALTER_SIDE_JOBS = """
    ALTER TABLE side_jobs
        ADD COLUMN IF NOT EXISTS job_type         VARCHAR(20) NOT NULL DEFAULT 'individual',
        ADD COLUMN IF NOT EXISTS broadcast_config JSONB
"""

_CREATE_APPLICATIONS = """
    CREATE TABLE IF NOT EXISTS side_job_applications (
        id          SERIAL PRIMARY KEY,
        side_job_id UUID        NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
        student_id  VARCHAR     NOT NULL REFERENCES users(id)     ON DELETE CASCADE,
        cover_note  TEXT,
        status      VARCHAR(20) NOT NULL DEFAULT 'pending',
        applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        reviewed_at TIMESTAMPTZ,
        UNIQUE (side_job_id, student_id)
    )
"""

_CREATE_GROUP_MEMBERS = """
    CREATE TABLE IF NOT EXISTS side_job_group_members (
        id               SERIAL PRIMARY KEY,
        side_job_id      UUID        NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
        student_id       VARCHAR     NOT NULL REFERENCES users(id)     ON DELETE CASCADE,
        role             VARCHAR(100),
        contribution_pct NUMERIC(5,2),
        joined_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (side_job_id, student_id)
    )
"""

_CREATE_DISPUTES = """
    CREATE TABLE IF NOT EXISTS side_job_disputes (
        id            SERIAL PRIMARY KEY,
        side_job_id   UUID         NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
        initiator_id  VARCHAR      NOT NULL REFERENCES users(id)     ON DELETE CASCADE,
        reason        VARCHAR(100) NOT NULL,
        description   TEXT         NOT NULL,
        evidence_urls JSONB        NOT NULL DEFAULT '[]',
        status        VARCHAR(20)  NOT NULL DEFAULT 'open',
        admin_id      VARCHAR      REFERENCES users(id) ON DELETE SET NULL,
        resolution    TEXT,
        created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        resolved_at   TIMESTAMPTZ
    )
"""

_CREATE_REPUTATION_VIEW = """
    CREATE OR REPLACE VIEW user_reputation AS
    SELECT
        ratee_id                       AS user_id,
        ROUND(AVG(score)::numeric, 2)  AS avg_score,
        COUNT(*)                       AS total_ratings,
        COUNT(DISTINCT side_job_id)    AS jobs_rated
    FROM side_job_ratings
    GROUP BY ratee_id
"""


def upgrade() -> None:
    op.execute(_ALTER_SIDE_JOBS)
    op.execute(_CREATE_APPLICATIONS)
    op.execute("CREATE INDEX IF NOT EXISTS ix_sja_job     ON side_job_applications (side_job_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_sja_student ON side_job_applications (student_id)")
    op.execute(_CREATE_GROUP_MEMBERS)
    op.execute("CREATE INDEX IF NOT EXISTS ix_sjgm_job     ON side_job_group_members (side_job_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_sjgm_student ON side_job_group_members (student_id)")
    op.execute(_CREATE_DISPUTES)
    op.execute("CREATE INDEX IF NOT EXISTS ix_sjd_job    ON side_job_disputes (side_job_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_sjd_status ON side_job_disputes (status)")
    op.execute(_CREATE_REPUTATION_VIEW)


def downgrade() -> None:
    op.execute("DROP VIEW IF EXISTS user_reputation")
    op.execute("DROP TABLE IF EXISTS side_job_disputes CASCADE")
    op.execute("DROP TABLE IF EXISTS side_job_group_members CASCADE")
    op.execute("DROP TABLE IF EXISTS side_job_applications CASCADE")
    op.execute("""
        ALTER TABLE side_jobs
            DROP COLUMN IF EXISTS job_type,
            DROP COLUMN IF EXISTS broadcast_config
    """)
