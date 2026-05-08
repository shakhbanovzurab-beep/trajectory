"""Internships module — periods, applications, agreements, handshakes, reviews, match scores, education trajectories.

Six new tables that mirror the side-jobs pattern (handshake/НЭП, ratings) but are
scoped to the company-wide internship cycle administered by the platform.
"""

from __future__ import annotations

from alembic import op


revision = "n8o9p0q1r2s3"
down_revision = "m7n8o9p0q1r2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    _create_periods()
    _create_applications()
    _create_agreements()
    _create_handshakes()
    _create_reviews()
    _create_match_scores()
    _create_trajectories()


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS education_trajectories CASCADE")
    op.execute("DROP TABLE IF EXISTS internship_match_scores CASCADE")
    op.execute("DROP TABLE IF EXISTS internship_reviews CASCADE")
    op.execute("DROP TABLE IF EXISTS internship_handshakes CASCADE")
    op.execute("DROP TABLE IF EXISTS internship_agreements CASCADE")
    op.execute("DROP TABLE IF EXISTS internship_applications CASCADE")
    op.execute("DROP TABLE IF EXISTS internship_periods CASCADE")


def _create_periods() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS internship_periods (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            name VARCHAR(200) NOT NULL,
            starts_at TIMESTAMPTZ NOT NULL,
            ends_at TIMESTAMPTZ NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'draft',
            pre_start_notified_at TIMESTAMPTZ,
            created_by_admin_id VARCHAR REFERENCES users(id) ON DELETE SET NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """)
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_periods_status "
        "ON internship_periods(status)"
    )


def _create_applications() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS internship_applications (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            period_id UUID NOT NULL REFERENCES internship_periods(id) ON DELETE CASCADE,
            student_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            company_user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            direction VARCHAR(20) NOT NULL,
            cover_note TEXT,
            payment_kind VARCHAR(10) NOT NULL DEFAULT 'unpaid',
            payment_amount NUMERIC(12, 2),
            currency CHAR(3) NOT NULL DEFAULT 'RUB',
            status VARCHAR(20) NOT NULL DEFAULT 'pending',
            rejection_reason TEXT,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            reviewed_at TIMESTAMPTZ,
            ip INET,
            user_agent VARCHAR(500),
            CONSTRAINT uq_internship_application_pair
                UNIQUE (period_id, student_id, company_user_id, direction)
        )
    """)
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_applications_student "
        "ON internship_applications(student_id, status)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_applications_company "
        "ON internship_applications(company_user_id, status)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_applications_period "
        "ON internship_applications(period_id)"
    )


def _create_agreements() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS internship_agreements (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            period_id UUID NOT NULL REFERENCES internship_periods(id) ON DELETE CASCADE,
            application_id UUID NOT NULL
                REFERENCES internship_applications(id) ON DELETE CASCADE,
            student_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            company_user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            payment_kind VARCHAR(10) NOT NULL DEFAULT 'unpaid',
            payment_amount NUMERIC(12, 2),
            currency CHAR(3) NOT NULL DEFAULT 'RUB',
            terms JSONB NOT NULL DEFAULT '{}',
            status VARCHAR(30) NOT NULL DEFAULT 'pending_signatures',
            starts_at TIMESTAMPTZ NOT NULL,
            ends_at TIMESTAMPTZ NOT NULL,
            completed_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """)
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_agreements_student "
        "ON internship_agreements(student_id, status)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_agreements_company "
        "ON internship_agreements(company_user_id, status)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_agreements_period "
        "ON internship_agreements(period_id)"
    )


def _create_handshakes() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS internship_handshakes (
            id SERIAL PRIMARY KEY,
            agreement_id UUID NOT NULL
                REFERENCES internship_agreements(id) ON DELETE CASCADE,
            party VARCHAR(20) NOT NULL,
            accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            ip INET,
            terms_version VARCHAR(32) NOT NULL DEFAULT '2.0',
            terms_hash VARCHAR(64) NOT NULL DEFAULT '',
            document_hash VARCHAR(64),
            platform_signature TEXT,
            signer_name VARCHAR(200),
            signer_email VARCHAR(200),
            CONSTRAINT uq_internship_handshake_party UNIQUE (agreement_id, party)
        )
    """)
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_handshakes_agreement "
        "ON internship_handshakes(agreement_id)"
    )


def _create_reviews() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS internship_reviews (
            id SERIAL PRIMARY KEY,
            agreement_id UUID NOT NULL
                REFERENCES internship_agreements(id) ON DELETE CASCADE,
            rater_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            ratee_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            rater_role VARCHAR(20) NOT NULL,
            score INT NOT NULL,
            comment TEXT,
            skill_assessment JSONB,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_internship_review_rater UNIQUE (agreement_id, rater_id)
        )
    """)
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_reviews_ratee "
        "ON internship_reviews(ratee_id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_reviews_agreement "
        "ON internship_reviews(agreement_id)"
    )


def _create_match_scores() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS internship_match_scores (
            id SERIAL PRIMARY KEY,
            period_id UUID NOT NULL REFERENCES internship_periods(id) ON DELETE CASCADE,
            student_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            company_user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            score DOUBLE PRECISION NOT NULL DEFAULT 0,
            features JSONB NOT NULL DEFAULT '{}',
            computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_internship_match_triple
                UNIQUE (period_id, student_id, company_user_id)
        )
    """)
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_match_student_score "
        "ON internship_match_scores(period_id, student_id, score DESC)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_match_company_score "
        "ON internship_match_scores(period_id, company_user_id, score DESC)"
    )


def _create_trajectories() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS education_trajectories (
            id SERIAL PRIMARY KEY,
            student_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            agreement_id UUID REFERENCES internship_agreements(id) ON DELETE SET NULL,
            model VARCHAR(50) NOT NULL DEFAULT 'deepseek-chat',
            generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            payload JSONB NOT NULL DEFAULT '{}',
            raw_response TEXT,
            status VARCHAR(20) NOT NULL DEFAULT 'generated',
            error TEXT
        )
    """)
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_education_trajectories_student "
        "ON education_trajectories(student_id, generated_at DESC)"
    )
