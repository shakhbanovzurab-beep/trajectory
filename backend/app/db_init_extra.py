"""Extra startup DDL helpers — split from db_init.py to stay under 1000 lines.

All functions follow the same pattern: idempotent CREATE TABLE IF NOT EXISTS
or ALTER TABLE ADD COLUMN IF NOT EXISTS. Called once at startup by db_init.
"""

import logging

from sqlalchemy import text

from app.database import async_session
from app.db_ddl import SHOP_DDL

logger = logging.getLogger(__name__)


# ── pgvector ─────────────────────────────────────────────────────


async def ensure_pgvector() -> None:
    """Enable pgvector extension and add embedding columns."""
    async with async_session() as db:
        await db.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await db.execute(text(
            "ALTER TABLE vacancies ADD COLUMN IF NOT EXISTS embedding vector(384)"
        ))
        await db.execute(text(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS embedding vector(384)"
        ))
        await db.commit()

# ── Employer files ───────────────────────────────────────────────


async def ensure_employer_files_table():
    """Create employer_files table for the 15 GB file storage feature."""
    async with async_session() as db:
        await db.execute(text("""
            CREATE TABLE IF NOT EXISTS employer_files (
                id VARCHAR(36) PRIMARY KEY,
                employer_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                name VARCHAR(500) NOT NULL,
                is_folder BOOLEAN NOT NULL DEFAULT FALSE,
                parent_id VARCHAR(36) REFERENCES employer_files(id) ON DELETE CASCADE,
                s3_key VARCHAR(1024),
                size BIGINT NOT NULL DEFAULT 0,
                mime_type VARCHAR(255),
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            )
        """))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_ef_employer ON employer_files (employer_id)"
        ))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_ef_parent ON employer_files (parent_id)"
        ))
        await db.commit()
        logger.info("employer_files table ensured")


async def ensure_student_portfolio_table():
    """Create student_portfolio_files table for the student portfolio feature."""
    async with async_session() as db:
        await db.execute(text("""
            CREATE TABLE IF NOT EXISTS student_portfolio_files (
                id VARCHAR(36) PRIMARY KEY,
                student_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                name VARCHAR(500) NOT NULL,
                is_folder BOOLEAN NOT NULL DEFAULT FALSE,
                parent_id VARCHAR(36) REFERENCES student_portfolio_files(id) ON DELETE CASCADE,
                s3_key VARCHAR(1024),
                short_url VARCHAR(512),
                size BIGINT NOT NULL DEFAULT 0,
                mime_type VARCHAR(255),
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            )
        """))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_spf_student ON student_portfolio_files (student_id)"
        ))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_spf_parent ON student_portfolio_files (parent_id)"
        ))
        await db.commit()
        logger.info("student_portfolio_files table ensured")


async def ensure_portfolio_consent_columns():
    """Add portfolio consent + per-student bucket columns to users."""
    async with async_session() as db:
        for stmt in [
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS portfolio_consent_at TIMESTAMPTZ",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS portfolio_bucket_id VARCHAR(64)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS portfolio_bucket_name VARCHAR(63)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS portfolio_access_key VARCHAR(128)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS portfolio_secret_key VARCHAR(255)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS portfolio_subdomain VARCHAR(253)",
        ]:
            await db.execute(text(stmt))
        await db.commit()
        logger.info("Portfolio consent columns ensured")


# ── Metrics & hypotheses ─────────────────────────────────────────


async def ensure_metrics_tables():
    """Create employer_subscriptions and user_event_log tables."""
    async with async_session() as db:
        await db.execute(text("""
            CREATE TABLE IF NOT EXISTS employer_subscriptions (
                id SERIAL PRIMARY KEY,
                employer_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                plan_name VARCHAR(100) NOT NULL,
                price_monthly DOUBLE PRECISION NOT NULL DEFAULT 0.0,
                status VARCHAR(20) NOT NULL DEFAULT 'trial',
                started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                cancelled_at TIMESTAMPTZ,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                updated_at TIMESTAMPTZ DEFAULT NOW()
            )
        """))
        await db.execute(text("""
            CREATE TABLE IF NOT EXISTS user_event_log (
                id SERIAL PRIMARY KEY,
                user_id VARCHAR REFERENCES users(id) ON DELETE CASCADE,
                event_type VARCHAR(50) NOT NULL,
                event_data JSONB,
                session_id VARCHAR(64),
                created_at TIMESTAMPTZ DEFAULT NOW()
            )
        """))
        for idx_sql in [
            "CREATE INDEX IF NOT EXISTS ix_esub_employer ON employer_subscriptions (employer_id)",
            "CREATE INDEX IF NOT EXISTS ix_esub_status ON employer_subscriptions (status)",
            "CREATE INDEX IF NOT EXISTS ix_esub_started ON employer_subscriptions (started_at)",
            "CREATE INDEX IF NOT EXISTS ix_uel_user ON user_event_log (user_id)",
            "CREATE INDEX IF NOT EXISTS ix_uel_type ON user_event_log (event_type)",
            "CREATE INDEX IF NOT EXISTS ix_uel_created ON user_event_log (created_at)",
        ]:
            await db.execute(text(idx_sql))
        await db.commit()
        logger.info("Metrics tables ensured")


async def ensure_hypotheses_table():
    """Create growth_hypotheses table."""
    async with async_session() as db:
        await db.execute(text("""
            CREATE TABLE IF NOT EXISTS growth_hypotheses (
                id SERIAL PRIMARY KEY,
                title VARCHAR(500) NOT NULL,
                description TEXT,
                category VARCHAR(100) NOT NULL DEFAULT 'Прочее',
                impact INTEGER NOT NULL DEFAULT 5,
                confidence INTEGER NOT NULL DEFAULT 5,
                ease INTEGER NOT NULL DEFAULT 5,
                ice_score DOUBLE PRECISION NOT NULL DEFAULT 5.0,
                expected_result TEXT,
                status VARCHAR(50) NOT NULL DEFAULT 'Новая',
                ai_comment TEXT,
                is_ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ
            )
        """))
        await db.commit()
        logger.info("Hypotheses table ensured")


# ── Token usage ──────────────────────────────────────────────────


async def ensure_token_usage_table():
    """Create ai_token_usage table for tracking API token consumption."""
    async with async_session() as db:
        await db.execute(text("""
            CREATE TABLE IF NOT EXISTS ai_token_usage (
                id BIGSERIAL PRIMARY KEY,
                created_at TIMESTAMPTZ DEFAULT NOW(),
                model VARCHAR(80) NOT NULL,
                model_group VARCHAR(40) NOT NULL,
                service VARCHAR(100) NOT NULL,
                prompt_tokens INTEGER NOT NULL DEFAULT 0,
                completion_tokens INTEGER NOT NULL DEFAULT 0,
                total_tokens INTEGER NOT NULL DEFAULT 0,
                cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
                cost_rub DOUBLE PRECISION NOT NULL DEFAULT 0
            )
        """))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_atu_created ON ai_token_usage (created_at)"
        ))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_atu_group ON ai_token_usage (model_group)"
        ))
        await db.commit()
        logger.info("Token usage table ensured")


# ── Push notifications ───────────────────────────────────────────


async def ensure_push_tables() -> None:
    async with async_session() as db:
        await db.execute(text("""
            CREATE TABLE IF NOT EXISTS push_subscriptions (
                id SERIAL PRIMARY KEY,
                user_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                endpoint TEXT NOT NULL UNIQUE,
                p256dh TEXT NOT NULL,
                auth TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT NOW()
            )
        """))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_push_sub_user"
            " ON push_subscriptions (user_id)"
        ))
        await db.commit()


# ── Shop ─────────────────────────────────────────────────────────


async def ensure_shop_tables() -> None:
    async with async_session() as db:
        for ddl in SHOP_DDL:
            await db.execute(text(ddl))
        await db.execute(text("""
            DO $$ BEGIN
                ALTER TABLE shop_products ADD COLUMN IF NOT EXISTS
                    embedding vector(384);
            EXCEPTION WHEN undefined_object THEN NULL;
            END $$
        """))
        await db.execute(text(
            "ALTER TABLE shop_products ADD COLUMN IF NOT EXISTS preview_file_s3_key VARCHAR"
        ))
        await db.commit()


# ── Telegram ingest ──────────────────────────────────────────────


async def ensure_telegram_ingest_tables() -> None:
    """Vacancy moderation columns + telegram_ingest table."""
    async with async_session() as db:
        await db.execute(text(
            "ALTER TABLE vacancies ADD COLUMN IF NOT EXISTS "
            "moderation_status VARCHAR(16) NOT NULL DEFAULT 'approved'"
        ))
        await db.execute(text(
            "ALTER TABLE vacancies ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP"
        ))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_vacancy_moderation_expires "
            "ON vacancies (moderation_status, expires_at, archived)"
        ))
        await db.execute(text("""
            CREATE TABLE IF NOT EXISTS telegram_ingest (
                id SERIAL PRIMARY KEY,
                chat_id BIGINT NOT NULL,
                message_id BIGINT NOT NULL,
                vacancy_id VARCHAR REFERENCES vacancies(id) ON DELETE SET NULL,
                raw_text TEXT,
                forward_from VARCHAR(200),
                created_at TIMESTAMP NOT NULL DEFAULT NOW(),
                CONSTRAINT uq_telegram_ingest_chat_message UNIQUE (chat_id, message_id)
            )
        """))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_telegram_ingest_vacancy "
            "ON telegram_ingest (vacancy_id)"
        ))
        await db.commit()


# ── Consent ──────────────────────────────────────────────────────


async def ensure_consent_schema():
    """Add 152-FZ consent columns to users and create user_consents table."""
    async with async_session() as db:
        for col in [
            "terms_accepted_at",
            "privacy_accepted_at",
            "pd_consent_accepted_at",
            "marketing_consent_accepted_at",
        ]:
            await db.execute(text(
                f"ALTER TABLE users ADD COLUMN IF NOT EXISTS {col} TIMESTAMPTZ"
            ))
        for col in [
            "terms_version",
            "privacy_version",
            "pd_consent_version",
            "marketing_consent_version",
        ]:
            await db.execute(text(
                f"ALTER TABLE users ADD COLUMN IF NOT EXISTS {col} VARCHAR(32)"
            ))
        await db.execute(text("""
            CREATE TABLE IF NOT EXISTS user_consents (
                id SERIAL PRIMARY KEY,
                user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                document_type VARCHAR(32) NOT NULL,
                document_version VARCHAR(32) NOT NULL,
                accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                ip_address VARCHAR(45),
                user_agent VARCHAR(512)
            )
        """))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_user_consents_user_id "
            "ON user_consents (user_id)"
        ))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_user_consents_user_doc "
            "ON user_consents (user_id, document_type)"
        ))
        await db.commit()
        logger.info("Consent schema ensured")


# ── Auth refresh tokens ──────────────────────────────────────────


async def ensure_auth_refresh_tokens_table():
    """Create auth_refresh_tokens table for persistent refresh-token rotation."""
    async with async_session() as db:
        await db.execute(text("""
            CREATE TABLE IF NOT EXISTS auth_refresh_tokens (
                id VARCHAR PRIMARY KEY,
                user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                token_hash VARCHAR(64) NOT NULL UNIQUE,
                expires_at TIMESTAMPTZ NOT NULL,
                revoked_at TIMESTAMPTZ,
                user_agent VARCHAR(255),
                ip_address VARCHAR(45),
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
        """))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_auth_refresh_user "
            "ON auth_refresh_tokens (user_id)"
        ))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_auth_refresh_expires "
            "ON auth_refresh_tokens (expires_at)"
        ))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_auth_refresh_user_active "
            "ON auth_refresh_tokens (user_id, revoked_at)"
        ))
        await db.commit()
