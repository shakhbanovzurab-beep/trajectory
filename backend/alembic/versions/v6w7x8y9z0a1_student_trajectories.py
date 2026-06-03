"""student_trajectories — profile-driven versioned skill-graph trajectories

Stores «Моя траектория» snapshots: one active version per student, previous
versions archived. Full roadmap graph in payload (JSONB), earned XP per node in
xp_snapshot, carried forward across PATCH updates.
"""

from __future__ import annotations

from alembic import op


revision = "v6w7x8y9z0a1"
down_revision = "u5v6w7x8y9z0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS student_trajectories (
            id                BIGSERIAL PRIMARY KEY,
            group_id          UUID NOT NULL,
            student_id        VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            version           INTEGER NOT NULL DEFAULT 1,
            based_on_version  INTEGER,
            status            VARCHAR(20) NOT NULL DEFAULT 'active',
            change_type       VARCHAR(20) NOT NULL DEFAULT 'FULL_REBUILD',
            target_role       VARCHAR(120),
            profile_hash      VARCHAR(64) NOT NULL DEFAULT '',
            model             VARCHAR(50) NOT NULL DEFAULT 'deepseek-chat',
            payload           JSONB NOT NULL DEFAULT '{}'::jsonb,
            xp_snapshot       JSONB NOT NULL DEFAULT '{}'::jsonb,
            skills_snapshot   JSONB NOT NULL DEFAULT '{}'::jsonb,
            raw_response      TEXT,
            error             TEXT,
            created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_student_trajectory_version
                UNIQUE (student_id, group_id, version)
        )
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_student_trajectories_student_status
        ON student_trajectories (student_id, status)
    """)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS student_trajectories")
