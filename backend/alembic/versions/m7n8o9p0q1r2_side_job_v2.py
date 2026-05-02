"""Side-jobs v2: unified domain — submissions, escrow, wallet, notifications, audit log

Replaces broadcast_config + addressing_mode + 13-state FSM with a flat schema:
- side_jobs: template, mode, assignment_kind, selection_mode, payment_rule,
  winner_count, total_budget, currency, terms_version + new 9-state FSM
- new tables: side_job_assignees, side_job_submissions, side_job_attachments,
  wallet_accounts, escrow_transactions, notifications, audit_log_entries,
  side_job_conversations
- side_job_applications, side_job_group_members, side_job_disputes — dropped
  (empty in production) and re-created with new shape (applications, disputes only)
- side_job_invitations — kept; SideJobGroupMember collapses into side_job_assignees
- user_reputation view extended with winner_rate / on_time_rate / dispute_lost_rate
"""

from __future__ import annotations

from alembic import op


revision = "m7n8o9p0q1r2"
down_revision = "l6m7n8o9p0q1"
branch_labels = None
depends_on = None


_DROP_OLD = (
    "DROP VIEW IF EXISTS user_reputation",
    "DROP TABLE IF EXISTS side_job_applications CASCADE",
    "DROP TABLE IF EXISTS side_job_group_members CASCADE",
    "DROP TABLE IF EXISTS side_job_disputes CASCADE",
)


_ALTER_SIDE_JOBS_ADD_COLUMNS = """
    ALTER TABLE side_jobs
        ADD COLUMN IF NOT EXISTS template          VARCHAR(20)  NOT NULL DEFAULT 'general',
        ADD COLUMN IF NOT EXISTS mode              VARCHAR(20)  NOT NULL DEFAULT 'named',
        ADD COLUMN IF NOT EXISTS assignment_kind   VARCHAR(20)  NOT NULL DEFAULT 'individual',
        ADD COLUMN IF NOT EXISTS selection_mode    VARCHAR(20)  NOT NULL DEFAULT 'first_come',
        ADD COLUMN IF NOT EXISTS payment_rule      VARCHAR(20)  NOT NULL DEFAULT 'single_winner',
        ADD COLUMN IF NOT EXISTS winner_count      INTEGER      NOT NULL DEFAULT 1,
        ADD COLUMN IF NOT EXISTS total_budget      NUMERIC(12,2),
        ADD COLUMN IF NOT EXISTS currency          CHAR(3)      NOT NULL DEFAULT 'RUB',
        ADD COLUMN IF NOT EXISTS terms_version     VARCHAR(32)  NOT NULL DEFAULT '2.0',
        ADD COLUMN IF NOT EXISTS submission_requirements JSONB  NOT NULL DEFAULT '{}',
        ADD COLUMN IF NOT EXISTS risk_score        INTEGER      NOT NULL DEFAULT 0
"""


_BACKFILL_SIDE_JOBS = """
    UPDATE side_jobs SET
        mode = COALESCE(addressing_mode, 'named'),
        assignment_kind = COALESCE(job_type, 'individual'),
        total_budget = COALESCE((compensation->>'amount')::numeric, NULL),
        currency = COALESCE(compensation->>'currency', 'RUB'),
        selection_mode = CASE
            WHEN broadcast_config IS NULL THEN 'first_come'
            WHEN broadcast_config->>'selection_mode' = 'manual'  THEN 'manual_pick'
            WHEN broadcast_config->>'selection_mode' = 'contest' THEN 'contest'
            WHEN broadcast_config->>'selection_mode' = 'auto'    THEN 'first_come'
            ELSE 'first_come'
        END,
        payment_rule = CASE
            WHEN broadcast_config IS NULL THEN 'single_winner'
            WHEN broadcast_config->>'payment_rule' = 'winner' THEN 'single_winner'
            WHEN broadcast_config->>'payment_rule' = 'split'  THEN 'split_top_n'
            WHEN broadcast_config->>'payment_rule' = 'all'    THEN 'equal_all_accepted'
            ELSE 'single_winner'
        END,
        winner_count = COALESCE((broadcast_config->>'winner_count')::int, 1),
        status = CASE status
            WHEN 'PUBLISHED'  THEN 'MATCHING'
            WHEN 'ASSIGNED'   THEN 'IN_PROGRESS'
            WHEN 'IN_REVIEW'  THEN 'REVIEW'
            WHEN 'ON_HOLD'    THEN 'IN_PROGRESS'
            WHEN 'ESCALATED'  THEN 'ARBITRATION'
            WHEN 'DECLINED'   THEN 'CANCELLED'
            ELSE status
        END
"""


_BACKFILL_ASSIGNEES = """
    INSERT INTO side_job_assignees (side_job_id, student_id, role, share_pct, joined_at)
    SELECT id, assigned_student_id, NULL, NULL, COALESCE(updated_at, created_at)
    FROM side_jobs
    WHERE assigned_student_id IS NOT NULL
    ON CONFLICT DO NOTHING
"""


_DROP_OBSOLETE_COLUMNS = """
    ALTER TABLE side_jobs
        DROP COLUMN IF EXISTS addressing_mode,
        DROP COLUMN IF EXISTS job_type,
        DROP COLUMN IF EXISTS broadcast_config
"""


_CREATE_ASSIGNEES = """
    CREATE TABLE IF NOT EXISTS side_job_assignees (
        id          SERIAL      PRIMARY KEY,
        side_job_id UUID        NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
        student_id  VARCHAR     NOT NULL REFERENCES users(id)     ON DELETE CASCADE,
        role        VARCHAR(100),
        share_pct   NUMERIC(5,2),
        joined_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        left_at     TIMESTAMPTZ,
        UNIQUE (side_job_id, student_id)
    )
"""

_CREATE_APPLICATIONS = """
    CREATE TABLE IF NOT EXISTS side_job_applications (
        id                 SERIAL      PRIMARY KEY,
        side_job_id        UUID        NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
        student_id         VARCHAR     NOT NULL REFERENCES users(id)     ON DELETE CASCADE,
        cover_note         TEXT,
        status             VARCHAR(20) NOT NULL DEFAULT 'pending',
        ip                 INET,
        user_agent         TEXT,
        device_fingerprint VARCHAR(64),
        applied_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        reviewed_at        TIMESTAMPTZ,
        UNIQUE (side_job_id, student_id)
    )
"""

_CREATE_SUBMISSIONS = """
    CREATE TABLE IF NOT EXISTS side_job_submissions (
        id                 SERIAL       PRIMARY KEY,
        side_job_id        UUID         NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
        student_id         VARCHAR      NOT NULL REFERENCES users(id)     ON DELETE CASCADE,
        version            INTEGER      NOT NULL DEFAULT 1,
        summary            TEXT,
        time_spent_minutes INTEGER,
        is_final           BOOLEAN      NOT NULL DEFAULT FALSE,
        submitted_at       TIMESTAMPTZ,
        score              INTEGER,
        is_winner          BOOLEAN      NOT NULL DEFAULT FALSE,
        award_amount       NUMERIC(12,2),
        awarded_at         TIMESTAMPTZ,
        revision_note      TEXT,
        ip                 INET,
        device_fingerprint VARCHAR(64),
        created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        UNIQUE (side_job_id, student_id, version)
    )
"""

_CREATE_ATTACHMENTS = """
    CREATE TABLE IF NOT EXISTS side_job_attachments (
        id            SERIAL       PRIMARY KEY,
        submission_id INTEGER      REFERENCES side_job_submissions(id) ON DELETE CASCADE,
        dispute_id    INTEGER,
        side_job_id   UUID         NOT NULL REFERENCES side_jobs(id)   ON DELETE CASCADE,
        s3_key        VARCHAR(500) NOT NULL,
        filename      VARCHAR(300) NOT NULL,
        kind          VARCHAR(20)  NOT NULL DEFAULT 'other',
        mime          VARCHAR(120) NOT NULL,
        size_bytes    BIGINT       NOT NULL DEFAULT 0,
        sha256        CHAR(64),
        exif          JSONB,
        geo           JSONB,
        uploaded_by   VARCHAR      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
    )
"""

_CREATE_DISPUTES = """
    CREATE TABLE IF NOT EXISTS side_job_disputes (
        id                  SERIAL      PRIMARY KEY,
        side_job_id         UUID        NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
        initiator_id        VARCHAR     NOT NULL REFERENCES users(id)     ON DELETE CASCADE,
        category            VARCHAR(20) NOT NULL DEFAULT 'other',
        description         TEXT        NOT NULL,
        evidence_attachments INTEGER[]  NOT NULL DEFAULT ARRAY[]::INTEGER[],
        status              VARCHAR(20) NOT NULL DEFAULT 'open',
        assigned_admin_id   VARCHAR     REFERENCES users(id) ON DELETE SET NULL,
        resolution_outcome  VARCHAR(30),
        resolution_text     TEXT,
        created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        resolved_at         TIMESTAMPTZ
    )
"""

_CREATE_WALLETS = """
    CREATE TABLE IF NOT EXISTS wallet_accounts (
        id           SERIAL      PRIMARY KEY,
        user_id      VARCHAR     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind         VARCHAR(20) NOT NULL,
        currency     CHAR(3)     NOT NULL DEFAULT 'RUB',
        balance      NUMERIC(14,2) NOT NULL DEFAULT 0,
        hold_balance NUMERIC(14,2) NOT NULL DEFAULT 0,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, kind, currency)
    )
"""

_CREATE_ESCROW = """
    CREATE TABLE IF NOT EXISTS escrow_transactions (
        id                SERIAL       PRIMARY KEY,
        side_job_id       UUID         NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
        op_type           VARCHAR(20)  NOT NULL,
        amount            NUMERIC(14,2) NOT NULL,
        currency          CHAR(3)      NOT NULL DEFAULT 'RUB',
        from_user_id      VARCHAR      REFERENCES users(id) ON DELETE SET NULL,
        to_user_id        VARCHAR      REFERENCES users(id) ON DELETE SET NULL,
        t_bank_payment_id VARCHAR(100),
        status            VARCHAR(20)  NOT NULL DEFAULT 'pending',
        idempotency_key   VARCHAR(120) NOT NULL,
        details           JSONB        NOT NULL DEFAULT '{}',
        created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        UNIQUE (idempotency_key)
    )
"""

_CREATE_NOTIFICATIONS = """
    CREATE TABLE IF NOT EXISTS notifications (
        id         SERIAL       PRIMARY KEY,
        user_id    VARCHAR      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind       VARCHAR(40)  NOT NULL,
        title      VARCHAR(200) NOT NULL,
        body       TEXT,
        link_url   VARCHAR(500),
        payload    JSONB        NOT NULL DEFAULT '{}',
        is_read    BOOLEAN      NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        read_at    TIMESTAMPTZ
    )
"""

_CREATE_AUDIT = """
    CREATE TABLE IF NOT EXISTS audit_log_entries (
        id          SERIAL       PRIMARY KEY,
        actor_id    VARCHAR      REFERENCES users(id) ON DELETE SET NULL,
        actor_role  VARCHAR(20),
        side_job_id UUID         REFERENCES side_jobs(id) ON DELETE SET NULL,
        action      VARCHAR(60)  NOT NULL,
        before      JSONB,
        after       JSONB,
        ip          INET,
        created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
    )
"""

_CREATE_CONVERSATIONS = """
    CREATE TABLE IF NOT EXISTS side_job_conversations (
        id              SERIAL       PRIMARY KEY,
        side_job_id     UUID         NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
        channel_id      INTEGER      NOT NULL,
        admin_added_at  TIMESTAMPTZ,
        created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        UNIQUE (side_job_id)
    )
"""

_CREATE_REPUTATION_VIEW = """
    CREATE OR REPLACE VIEW user_reputation AS
    WITH ratings AS (
        SELECT ratee_id AS user_id,
               ROUND(AVG(score)::numeric, 2)              AS avg_score,
               COUNT(*)                                    AS total_ratings,
               COUNT(DISTINCT side_job_id)                AS jobs_rated
          FROM side_job_ratings
         GROUP BY ratee_id
    ),
    student_outcomes AS (
        SELECT a.student_id AS user_id,
               COUNT(*) FILTER (WHERE j.status IN ('CLOSED','ACCEPTED','PAID')) AS closed_count,
               COUNT(*) FILTER (WHERE EXISTS (
                   SELECT 1 FROM side_job_submissions s
                    WHERE s.side_job_id = j.id AND s.student_id = a.student_id AND s.is_winner
               )) AS winner_count,
               COUNT(*) FILTER (WHERE j.status IN ('CLOSED','ACCEPTED','PAID')
                   AND (j.deadline IS NULL OR j.updated_at <= j.deadline)) AS on_time_count,
               COUNT(*) FILTER (WHERE EXISTS (
                   SELECT 1 FROM side_job_disputes d
                    WHERE d.side_job_id = j.id
                      AND d.initiator_id <> a.student_id
                      AND d.resolution_outcome IN ('refund_full','refund_partial')
               )) AS dispute_lost_count
          FROM side_job_assignees a
          JOIN side_jobs j ON j.id = a.side_job_id
         GROUP BY a.student_id
    )
    SELECT u.id AS user_id,
           r.avg_score,
           COALESCE(r.total_ratings, 0)  AS total_ratings,
           COALESCE(r.jobs_rated, 0)     AS jobs_rated,
           COALESCE(o.closed_count, 0)   AS closed_count,
           COALESCE(o.winner_count, 0)   AS winner_count,
           CASE WHEN COALESCE(o.closed_count, 0) > 0
                THEN ROUND(o.winner_count::numeric / o.closed_count, 3)
                ELSE NULL END             AS winner_rate,
           CASE WHEN COALESCE(o.closed_count, 0) > 0
                THEN ROUND(o.on_time_count::numeric / o.closed_count, 3)
                ELSE NULL END             AS on_time_rate,
           CASE WHEN COALESCE(o.closed_count, 0) > 0
                THEN ROUND(o.dispute_lost_count::numeric / o.closed_count, 3)
                ELSE 0 END                AS dispute_lost_rate
      FROM users u
      LEFT JOIN ratings r          ON r.user_id = u.id
      LEFT JOIN student_outcomes o ON o.user_id = u.id
     WHERE r.user_id IS NOT NULL OR o.user_id IS NOT NULL
"""


_CREATE_INDEXES = [
    "CREATE INDEX IF NOT EXISTS ix_sja_job              ON side_job_assignees   (side_job_id)",
    "CREATE INDEX IF NOT EXISTS ix_sja_student          ON side_job_assignees   (student_id)",
    "CREATE INDEX IF NOT EXISTS ix_sj_app_job           ON side_job_applications(side_job_id)",
    "CREATE INDEX IF NOT EXISTS ix_sj_app_student       ON side_job_applications(student_id)",
    "CREATE INDEX IF NOT EXISTS ix_sj_sub_job           ON side_job_submissions (side_job_id)",
    "CREATE INDEX IF NOT EXISTS ix_sj_sub_student       ON side_job_submissions (student_id)",
    "CREATE INDEX IF NOT EXISTS ix_sj_sub_winner        ON side_job_submissions (side_job_id, is_winner)",
    "CREATE INDEX IF NOT EXISTS ix_sj_att_submission    ON side_job_attachments (submission_id)",
    "CREATE INDEX IF NOT EXISTS ix_sj_att_job           ON side_job_attachments (side_job_id)",
    "CREATE INDEX IF NOT EXISTS ix_sj_disp_job          ON side_job_disputes    (side_job_id)",
    "CREATE INDEX IF NOT EXISTS ix_sj_disp_status       ON side_job_disputes    (status)",
    "CREATE INDEX IF NOT EXISTS ix_sj_disp_admin        ON side_job_disputes    (assigned_admin_id)",
    "CREATE INDEX IF NOT EXISTS ix_wallet_user          ON wallet_accounts      (user_id)",
    "CREATE INDEX IF NOT EXISTS ix_escrow_job           ON escrow_transactions  (side_job_id)",
    "CREATE INDEX IF NOT EXISTS ix_escrow_status        ON escrow_transactions  (status)",
    "CREATE INDEX IF NOT EXISTS ix_notif_user_unread    ON notifications        (user_id, is_read, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS ix_audit_job            ON audit_log_entries    (side_job_id)",
    "CREATE INDEX IF NOT EXISTS ix_audit_actor          ON audit_log_entries    (actor_id)",
    "CREATE INDEX IF NOT EXISTS ix_sj_template          ON side_jobs            (template)",
    "CREATE INDEX IF NOT EXISTS ix_sj_mode              ON side_jobs            (mode)",
]


def _drop_old() -> None:
    for stmt in _DROP_OLD:
        op.execute(stmt)


def _alter_side_jobs() -> None:
    op.execute(_ALTER_SIDE_JOBS_ADD_COLUMNS)
    op.execute(_BACKFILL_SIDE_JOBS)


def _create_new_tables() -> None:
    op.execute(_CREATE_ASSIGNEES)
    op.execute(_CREATE_APPLICATIONS)
    op.execute(_CREATE_SUBMISSIONS)
    op.execute(_CREATE_ATTACHMENTS)
    op.execute(_CREATE_DISPUTES)
    op.execute(_CREATE_WALLETS)
    op.execute(_CREATE_ESCROW)
    op.execute(_CREATE_NOTIFICATIONS)
    op.execute(_CREATE_AUDIT)
    op.execute(_CREATE_CONVERSATIONS)


def _create_indexes() -> None:
    for stmt in _CREATE_INDEXES:
        op.execute(stmt)


def upgrade() -> None:
    _drop_old()
    _alter_side_jobs()
    _create_new_tables()
    op.execute(_BACKFILL_ASSIGNEES)
    op.execute(_DROP_OBSOLETE_COLUMNS)
    _create_indexes()
    op.execute(_CREATE_REPUTATION_VIEW)


_DOWNGRADE_STEPS = (
    "DROP VIEW IF EXISTS user_reputation",
    "DROP TABLE IF EXISTS side_job_conversations CASCADE",
    "DROP TABLE IF EXISTS audit_log_entries      CASCADE",
    "DROP TABLE IF EXISTS notifications          CASCADE",
    "DROP TABLE IF EXISTS escrow_transactions    CASCADE",
    "DROP TABLE IF EXISTS wallet_accounts        CASCADE",
    "DROP TABLE IF EXISTS side_job_disputes      CASCADE",
    "DROP TABLE IF EXISTS side_job_attachments   CASCADE",
    "DROP TABLE IF EXISTS side_job_submissions   CASCADE",
    "DROP TABLE IF EXISTS side_job_applications  CASCADE",
    "DROP TABLE IF EXISTS side_job_assignees     CASCADE",
    "ALTER TABLE side_jobs ADD COLUMN IF NOT EXISTS addressing_mode VARCHAR(20) NOT NULL DEFAULT 'named'",
    "ALTER TABLE side_jobs ADD COLUMN IF NOT EXISTS job_type VARCHAR(20) NOT NULL DEFAULT 'individual'",
    "ALTER TABLE side_jobs ADD COLUMN IF NOT EXISTS broadcast_config JSONB",
    "ALTER TABLE side_jobs DROP COLUMN IF EXISTS template",
    "ALTER TABLE side_jobs DROP COLUMN IF EXISTS mode",
    "ALTER TABLE side_jobs DROP COLUMN IF EXISTS assignment_kind",
    "ALTER TABLE side_jobs DROP COLUMN IF EXISTS selection_mode",
    "ALTER TABLE side_jobs DROP COLUMN IF EXISTS payment_rule",
    "ALTER TABLE side_jobs DROP COLUMN IF EXISTS winner_count",
    "ALTER TABLE side_jobs DROP COLUMN IF EXISTS total_budget",
    "ALTER TABLE side_jobs DROP COLUMN IF EXISTS currency",
    "ALTER TABLE side_jobs DROP COLUMN IF EXISTS terms_version",
    "ALTER TABLE side_jobs DROP COLUMN IF EXISTS submission_requirements",
    "ALTER TABLE side_jobs DROP COLUMN IF EXISTS risk_score",
)


def downgrade() -> None:
    for stmt in _DOWNGRADE_STEPS:
        op.execute(stmt)
