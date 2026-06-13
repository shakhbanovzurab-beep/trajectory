"""Database initialization: table creation, migrations, seeding.

DEPRECATED: kept as a safety net while the project migrates to
Alembic-driven schema management. New tables should ship as an Alembic
revision under ``alembic/versions/`` and not be added here. See
``docs/ALEMBIC.md`` for the transition plan.

Extracted from main.py to keep the entrypoint slim.
All functions are called once at startup via ``db_startup``.
"""

import json
import logging
import os

from sqlalchemy import text

from app.database import async_session
from app.services.auth_service import hash_password
from app.db_ddl import (
    CHANNEL_DDL, CHANNEL_ALTER_COLS, BOT_USERS, DEFAULT_CHANNELS,
    OBSOLETE_CHANNELS, CALENDAR_DDL,
)
from app.db_init_extra import (
    ensure_employer_files_table as _ensure_employer_files_table,
    ensure_student_portfolio_table as _ensure_student_portfolio_table,
    ensure_portfolio_consent_columns as _ensure_portfolio_consent_columns,
    ensure_metrics_tables as _ensure_metrics_tables,
    ensure_hypotheses_table as _ensure_hypotheses_table,
    ensure_token_usage_table as _ensure_token_usage_table,
    ensure_push_tables as _ensure_push_tables,
    ensure_shop_tables as _ensure_shop_tables,
    ensure_telegram_ingest_tables as _ensure_telegram_ingest_tables,
    ensure_consent_schema as _ensure_consent_schema,
    ensure_auth_refresh_tokens_table as _ensure_auth_refresh_tokens_table,
    ensure_pgvector as _ensure_pgvector,
)

logger = logging.getLogger(__name__)

ADMIN_ID = "00000000-0000-0000-0000-000000000001"
ADMIN_EMAIL = "AbuMuhammad"
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "Zagidat1994!")
ADMIN_NAME = "AbuMuhammad"


# ── Core tables ──────────────────────────────────────────────────


async def _ensure_tables():
    """Create new tables if they don't exist."""
    async with async_session() as db:
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS pricing_config (
                key VARCHAR(50) PRIMARY KEY,
                value VARCHAR(50) NOT NULL
            )
        """)
        )
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS saved_searches (
                id SERIAL PRIMARY KEY,
                user_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                name VARCHAR(200) NOT NULL,
                filters JSONB NOT NULL DEFAULT '{}',
                notify BOOLEAN NOT NULL DEFAULT FALSE,
                last_count INTEGER NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
        """)
        )
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_saved_search_user ON saved_searches (user_id)"))
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS favorite_vacancies (
                id SERIAL PRIMARY KEY,
                user_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                vacancy_id VARCHAR REFERENCES vacancies(id) ON DELETE CASCADE NOT NULL,
                created_at TIMESTAMP DEFAULT NOW(),
                UNIQUE(user_id, vacancy_id)
            )
        """)
        )
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_fav_user ON favorite_vacancies (user_id)"))
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS vacancy_interactions (
                id SERIAL PRIMARY KEY,
                user_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                vacancy_id VARCHAR REFERENCES vacancies(id) ON DELETE CASCADE NOT NULL,
                action VARCHAR(20) NOT NULL,
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)
        )
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_vi_user_id ON vacancy_interactions (user_id)"))
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_vi_vacancy_id ON vacancy_interactions (vacancy_id)"))
        await db.execute(
            text("CREATE INDEX IF NOT EXISTS ix_vi_user_action ON vacancy_interactions (user_id, action)")
        )
        await db.execute(
            text("CREATE INDEX IF NOT EXISTS ix_vi_user_vacancy ON vacancy_interactions (user_id, vacancy_id, action)")
        )
        await db.execute(text("""
            CREATE TABLE IF NOT EXISTS resume_views (
                id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
                candidate_id VARCHAR NOT NULL,
                employer_id VARCHAR NOT NULL,
                company_name VARCHAR(200),
                created_at TIMESTAMPTZ DEFAULT now()
            )
        """))
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_rv_candidate ON resume_views (candidate_id)"))
        await db.execute(
            text("CREATE INDEX IF NOT EXISTS ix_rv_employer_candidate ON resume_views (employer_id, candidate_id)")
        )
        await db.commit()
        logger.info("Tables ensured")


# ── Employer columns & tables ────────────────────────────────────


async def _ensure_employer_columns():
    """Add employer columns to vacancies if missing."""
    async with async_session() as db:
        for col, col_type in [
            ("employer_id", "VARCHAR"),
            ("employer_url", "VARCHAR"),
            ("employer_logo", "VARCHAR"),
            ("source", "VARCHAR(20) DEFAULT 'hh'"),
            ("created_by", "VARCHAR REFERENCES users(id)"),
        ]:
            await db.execute(text(f"ALTER TABLE vacancies ADD COLUMN IF NOT EXISTS {col} {col_type}"))
        await db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_employer BOOLEAN DEFAULT FALSE"))
        await db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS resume_data TEXT"))
        await db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS resume_content_type VARCHAR"))
        await db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS resume_s3_key VARCHAR"))
        await db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS oauth_provider VARCHAR"))
        await db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS oauth_id VARCHAR"))
        await db.execute(text("ALTER TABLE users ALTER COLUMN hashed_password DROP NOT NULL"))
        await db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(30)"))
        await db.execute(text(
            "DO $$ BEGIN "
            "ALTER TABLE users ADD CONSTRAINT users_username_unique UNIQUE (username); "
            "EXCEPTION WHEN duplicate_table THEN NULL; END $$"
        ))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_users_username ON users (username)"
        ))
        await db.commit()
        logger.info("Employer columns ensured")


async def _ensure_employer_tables():
    """Create employer-specific tables if they don't exist."""
    async with async_session() as db:
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS company_profiles (
                id SERIAL PRIMARY KEY,
                user_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL UNIQUE,
                company_name VARCHAR(200) NOT NULL,
                description TEXT,
                website VARCHAR,
                logo_url VARCHAR,
                industry VARCHAR(100),
                employee_count VARCHAR(50),
                city VARCHAR(100),
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
        """)
        )
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS interview_invitations (
                id SERIAL PRIMARY KEY,
                employer_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                candidate_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                vacancy_id VARCHAR REFERENCES vacancies(id) ON DELETE CASCADE NOT NULL,
                message TEXT,
                status VARCHAR(20) NOT NULL DEFAULT 'pending',
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
        """)
        )
        await db.execute(
            text("CREATE INDEX IF NOT EXISTS ix_invitation_employer ON interview_invitations (employer_id)")
        )
        await db.execute(
            text("CREATE INDEX IF NOT EXISTS ix_invitation_candidate ON interview_invitations (candidate_id)")
        )
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_company_profile_user ON company_profiles (user_id)"))
        await db.execute(
            text(
                "ALTER TABLE interview_invitations ADD COLUMN IF NOT EXISTS initiated_by VARCHAR(20) DEFAULT 'employer'"
            )
        )
        await db.execute(text("ALTER TABLE interview_invitations ADD COLUMN IF NOT EXISTS meeting_room_id VARCHAR"))
        await db.execute(text("ALTER TABLE interview_invitations ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMP"))
        await db.execute(text("ALTER TABLE interview_invitations ADD COLUMN IF NOT EXISTS scheduled_end TIMESTAMP"))
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS messages (
                id SERIAL PRIMARY KEY,
                invitation_id INTEGER REFERENCES interview_invitations(id) ON DELETE CASCADE NOT NULL,
                sender_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                text TEXT NOT NULL,
                is_read BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)
        )
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_messages_invitation ON messages (invitation_id)"))
        await db.commit()
        logger.info("Employer tables ensured")


# ── Reviews ──────────────────────────────────────────────────────


async def _ensure_review_tables():
    """Create company_reviews table if it doesn't exist."""
    async with async_session() as db:
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS company_reviews (
                id SERIAL PRIMARY KEY,
                user_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                company_name VARCHAR(300) NOT NULL,
                company_name_normalized VARCHAR(300) NOT NULL,
                job_title VARCHAR(200) NOT NULL,
                answers JSONB NOT NULL DEFAULT '[]',
                quality_score FLOAT DEFAULT 0.0,
                is_valid BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
        """)
        )
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_cr_user ON company_reviews (user_id)"))
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_cr_company ON company_reviews (company_name_normalized)"))
        await db.execute(
            text("""
            CREATE UNIQUE INDEX IF NOT EXISTS ix_cr_user_company
            ON company_reviews (user_id, company_name_normalized)
        """)
        )
        await db.execute(text("ALTER TABLE company_reviews ADD COLUMN IF NOT EXISTS metrics JSONB"))
        await db.commit()
        logger.info("Company reviews table ensured")


# ── Indexes ──────────────────────────────────────────────────────


async def _ensure_indexes():
    indexes = [
        "CREATE INDEX IF NOT EXISTS ix_vacancy_archived_published ON vacancies (archived, published_at)",
        "CREATE INDEX IF NOT EXISTS ix_vacancy_direction ON vacancies (direction)",
        "CREATE INDEX IF NOT EXISTS ix_vacancy_experience ON vacancies (experience)",
        "CREATE INDEX IF NOT EXISTS ix_vacancy_area ON vacancies (area)",
        "CREATE INDEX IF NOT EXISTS ix_vacancy_created_at ON vacancies (created_at)",
        "CREATE INDEX IF NOT EXISTS ix_vacancy_archived_direction ON vacancies (archived, direction)",
        "CREATE INDEX IF NOT EXISTS ix_users_created_at ON users (created_at)",
    ]
    async with async_session() as db:
        for idx_sql in indexes:
            await db.execute(text(idx_sql))
        await db.commit()
        logger.info("Database indexes ensured")


# ── Admin seed ───────────────────────────────────────────────────


async def _seed_admin():
    async with async_session() as db:
        await db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT FALSE"))
        await db.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN DEFAULT FALSE"))
        await db.execute(text(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_plan VARCHAR(10) NOT NULL DEFAULT 'free'"
        ))
        await db.execute(text(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS pro_until TIMESTAMPTZ"
        ))
        await db.execute(text(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS "
            "email_order_updates BOOLEAN NOT NULL DEFAULT TRUE"
        ))
        await db.execute(text(
            "ALTER TABLE shop_wishlist_items ADD COLUMN IF NOT EXISTS "
            "notify_back_in_stock BOOLEAN NOT NULL DEFAULT TRUE"
        ))
        await db.execute(text(
            "ALTER TABLE shop_products ADD COLUMN IF NOT EXISTS "
            "pro_price INTEGER"
        ))
        await db.execute(text(
            "ALTER TABLE shop_product_reviews ADD COLUMN IF NOT EXISTS "
            "unhelpful_count INTEGER NOT NULL DEFAULT 0"
        ))
        await db.execute(text(
            "ALTER TABLE shop_wishlist_items ALTER COLUMN "
            "notify_price_drop SET DEFAULT TRUE"
        ))
        await db.execute(text(
            "CREATE TABLE IF NOT EXISTS shop_review_votes ("
            "id SERIAL PRIMARY KEY, "
            "review_id INTEGER NOT NULL REFERENCES shop_product_reviews(id) ON DELETE CASCADE, "
            "user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE, "
            "vote SMALLINT NOT NULL, "
            "created_at TIMESTAMP DEFAULT NOW(), "
            "UNIQUE(review_id, user_id))"
        ))
        await db.commit()

        existing = await db.execute(text("SELECT id FROM users WHERE id = :id"), {"id": ADMIN_ID})
        if existing.scalar_one_or_none() is None:
            hashed = hash_password(ADMIN_PASSWORD)
            onboarding = json.dumps({"current_role": "admin"})
            await db.execute(
                text("""
                INSERT INTO users (id, email, hashed_password, name, is_verified, is_admin, onboarding)
                VALUES (:id, :email, :pwd, :name, TRUE, TRUE, :onboarding)
            """),
                {
                    "id": ADMIN_ID,
                    "email": ADMIN_EMAIL,
                    "pwd": hashed,
                    "name": ADMIN_NAME,
                    "onboarding": onboarding,
                },
            )
            await db.commit()
            logger.info("Admin user seeded")
        else:
            logger.info("Admin user already exists")


# ── Channels ─────────────────────────────────────────────────────


async def _ensure_bot_users():
    """Upsert bot user rows so FK constraints are satisfied for bot messages."""
    async with async_session() as db:
        for bot_id, bot_email, bot_name in BOT_USERS:
            await db.execute(
                text(
                    "INSERT INTO users (id, email, name, is_verified, is_admin, is_employer, is_blocked) "
                    "VALUES (:id, :email, :name, TRUE, FALSE, FALSE, FALSE) "
                    "ON CONFLICT (id) DO NOTHING"
                ),
                {"id": bot_id, "email": bot_email, "name": bot_name},
            )
        await db.commit()
        logger.info("Bot users ensured")


def _ensure_rag_dir() -> None:
    """Create /data/rag base directory if it doesn't exist."""
    os.makedirs("/data/rag", exist_ok=True)
    logger.info("RAG data directory ensured at /data/rag")


async def _ensure_channel_tables():
    """Create channels and channel_messages tables, seed default channels."""
    async with async_session() as db:
        for ddl in CHANNEL_DDL:
            await db.execute(text(ddl))
        for table, col, coltype in CHANNEL_ALTER_COLS:
            await db.execute(text(
                f"DO $$ BEGIN ALTER TABLE {table} ADD COLUMN {col} {coltype};"
                " EXCEPTION WHEN duplicate_column THEN NULL; END $$"
            ))
        await db.execute(
            text("DELETE FROM channels WHERE slug = ANY(:slugs)"),
            {"slugs": OBSOLETE_CHANNELS},
        )
        # Legacy side-job chat channels (Phase 3a: slug "sj-<id>", name
        # "Подработка · …") leaked into the community list. Side-job chat now
        # uses its own infra (side_job_messages), so drop them; child rows
        # (messages, bans, reads) cascade.
        await db.execute(text("DELETE FROM channels WHERE slug LIKE 'sj-%'"))
        for slug, name, admin_only, sort_order in DEFAULT_CHANNELS:
            await db.execute(
                text(
                    "INSERT INTO channels (slug, name, admin_only, sort_order) "
                    "VALUES (:slug, :name, :admin_only, :sort_order) "
                    "ON CONFLICT (slug) DO UPDATE SET sort_order = :sort_order"
                ),
                {"slug": slug, "name": name, "admin_only": admin_only, "sort_order": sort_order},
            )
        await db.commit()
        logger.info("Channel tables ensured and seeded")


# ── Resume migration ─────────────────────────────────────────────


async def _migrate_resumes_to_s3():
    """One-time migration: move base64 resumes from DB to S3."""
    from app.services import s3_service
    import base64 as b64mod

    async with async_session() as db:
        result = await db.execute(
            text(
                "SELECT id, resume_filename, resume_data, resume_content_type "
                "FROM users WHERE resume_data IS NOT NULL AND resume_s3_key IS NULL"
            )
        )
        rows = result.fetchall()
        if not rows:
            return
        logger.info("Migrating %d resumes to S3...", len(rows))
        for row in rows:
            user_id, filename, data, content_type = row
            try:
                content = b64mod.b64decode(data)
                s3_key = s3_service.upload_resume(
                    user_id,
                    filename or "resume",
                    content,
                    content_type or "application/octet-stream",
                )
                await db.execute(
                    text("UPDATE users SET resume_s3_key = :key, resume_data = NULL WHERE id = :id"),
                    {"key": s3_key, "id": user_id},
                )
            except Exception:
                logger.exception("Failed to migrate resume for user %s", user_id)
        await db.commit()
        logger.info("Resume migration to S3 complete")


# ── Direct messages ──────────────────────────────────────────────


async def _ensure_dm_tables():
    """Create direct_conversations and direct_messages tables."""
    async with async_session() as db:
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS direct_conversations (
                id SERIAL PRIMARY KEY,
                user1_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                user2_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                last_message_text TEXT,
                last_message_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT NOW(),
                UNIQUE(user1_id, user2_id)
            )
        """)
        )
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS direct_messages (
                id SERIAL PRIMARY KEY,
                conversation_id INTEGER REFERENCES direct_conversations(id) ON DELETE CASCADE NOT NULL,
                sender_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                text TEXT,
                message_type VARCHAR(20) DEFAULT 'text' NOT NULL,
                file_url VARCHAR,
                file_name VARCHAR,
                file_size INTEGER,
                file_content_type VARCHAR,
                duration INTEGER,
                waveform_data TEXT,
                thumbnail_url VARCHAR,
                is_read BOOLEAN DEFAULT FALSE NOT NULL,
                reply_to_id INTEGER REFERENCES direct_messages(id) ON DELETE SET NULL,
                created_at TIMESTAMP DEFAULT NOW()
            )
        """)
        )
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_dm_conv ON direct_messages (conversation_id, created_at)"))
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_dc_user1 ON direct_conversations (user1_id)"))
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_dc_user2 ON direct_conversations (user2_id)"))
        await db.execute(
            text("ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS transcription TEXT")
        )
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS direct_message_reactions (
                id SERIAL PRIMARY KEY,
                message_id INTEGER REFERENCES direct_messages(id) ON DELETE CASCADE NOT NULL,
                user_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                emoji VARCHAR(10) NOT NULL,
                created_at TIMESTAMP DEFAULT NOW(),
                UNIQUE(message_id, user_id, emoji)
            )
        """)
        )
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_dmr_msg ON direct_message_reactions (message_id)"))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_dm_unread ON direct_messages (conversation_id, sender_id, is_read) "
            "WHERE is_read = FALSE"
        ))
        await db.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_dm_conv_id_desc ON direct_messages (conversation_id, id DESC)"
        ))
        await db.execute(
            text(
                "ALTER TABLE direct_conversations ADD COLUMN IF NOT EXISTS deleted_for VARCHAR[] NOT NULL DEFAULT '{}'"
            )
        )
        await db.commit()
        logger.info("DM tables ensured")


# ── Analytics ────────────────────────────────────────────────────


async def _ensure_analytics_tables():
    async with async_session() as db:
        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS page_views (
                id SERIAL PRIMARY KEY,
                session_id VARCHAR(64) NOT NULL,
                user_id VARCHAR,
                path VARCHAR(512) NOT NULL,
                referrer TEXT,
                timestamp TIMESTAMPTZ DEFAULT NOW(),
                duration FLOAT,
                user_agent TEXT,
                browser VARCHAR(100),
                browser_version VARCHAR(50),
                os VARCHAR(100),
                os_version VARCHAR(50),
                device_type VARCHAR(20),
                screen_width INTEGER,
                screen_height INTEGER,
                viewport_width INTEGER,
                viewport_height INTEGER,
                pixel_ratio FLOAT,
                language VARCHAR(20),
                timezone VARCHAR(100),
                connection_type VARCHAR(50),
                ip_address VARCHAR(45),
                country VARCHAR(100),
                city VARCHAR(100),
                is_pwa VARCHAR(10),
                theme VARCHAR(10),
                touch_support VARCHAR(5),
                cookies_enabled VARCHAR(5),
                do_not_track VARCHAR(5),
                utm_source VARCHAR(200),
                utm_medium VARCHAR(200),
                utm_campaign VARCHAR(200)
            )
        """)
        )
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_pv_session ON page_views (session_id)"))
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_pv_user ON page_views (user_id)"))
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_pv_path ON page_views (path)"))
        await db.execute(text("CREATE INDEX IF NOT EXISTS ix_pv_ts ON page_views (timestamp)"))
        await db.commit()
        logger.info("Analytics tables ensured")


# ── Calendar ─────────────────────────────────────────────────────


async def _ensure_calendar_tables():
    async with async_session() as db:
        for ddl in CALENDAR_DDL:
            await db.execute(text(ddl))
        await db.commit()
        logger.info("Calendar tables ensured")


# ── Interview ────────────────────────────────────────────────────


async def _ensure_interview_tables():
    """Create interview_sessions table for the voice interview trainer."""
    async with async_session() as db:
        row = await db.execute(
            text("""
                SELECT data_type FROM information_schema.columns
                WHERE table_name = 'interview_sessions' AND column_name = 'id'
            """)
        )
        id_type = row.scalar_one_or_none()
        if id_type is not None and id_type != "character varying":
            await db.execute(text("DROP TABLE IF EXISTS interview_sessions CASCADE"))
            logger.info("Dropped interview_sessions (wrong id type: %s)", id_type)

        await db.execute(
            text("""
            CREATE TABLE IF NOT EXISTS interview_sessions (
                id VARCHAR(36) PRIMARY KEY,
                user_id VARCHAR REFERENCES users(id) ON DELETE CASCADE NOT NULL,
                direction VARCHAR(50) NOT NULL DEFAULT 'data_science',
                language VARCHAR(5) NOT NULL DEFAULT 'ru',
                status VARCHAR(20) NOT NULL DEFAULT 'created',
                questions_count INTEGER NOT NULL DEFAULT 0,
                duration_seconds INTEGER,
                transcript JSONB DEFAULT '[]',
                feedback JSONB,
                overall_score FLOAT,
                started_at TIMESTAMPTZ,
                ended_at TIMESTAMPTZ,
                created_at TIMESTAMPTZ DEFAULT NOW()
            )
        """)
        )
        _interview_cols = [
            ("direction", "VARCHAR(50) NOT NULL DEFAULT 'data_science'"),
            ("language", "VARCHAR(5) NOT NULL DEFAULT 'ru'"),
            ("status", "VARCHAR(20) NOT NULL DEFAULT 'created'"),
            ("questions_count", "INTEGER NOT NULL DEFAULT 0"),
            ("duration_seconds", "INTEGER"),
            ("transcript", "JSONB DEFAULT '[]'"),
            ("feedback", "JSONB"),
            ("overall_score", "FLOAT"),
            ("started_at", "TIMESTAMPTZ"),
            ("ended_at", "TIMESTAMPTZ"),
            ("created_at", "TIMESTAMPTZ DEFAULT NOW()"),
        ]
        for col, col_type in _interview_cols:
            await db.execute(
                text(
                    f"ALTER TABLE interview_sessions "
                    f"ADD COLUMN IF NOT EXISTS {col} {col_type}"
                )
            )
        await db.execute(
            text("CREATE INDEX IF NOT EXISTS ix_is_user ON interview_sessions (user_id)")
        )
        await db.execute(
            text("CREATE INDEX IF NOT EXISTS ix_is_created ON interview_sessions (created_at)")
        )
        await db.commit()
        logger.info("Interview tables ensured")




# ── Orchestrator ─────────────────────────────────────────────────


async def _run_step(name: str, coro) -> None:
    """Run a startup step, logging and swallowing errors so subsequent steps still run."""
    try:
        await coro
    except Exception as exc:
        logger.error("DB startup step %r failed (skipped): %s", name, exc)


_STARTUP_ADVISORY_LOCK_KEY = 7326917421  # arbitrary fixed 64-bit id for db_startup


async def _run_startup_steps() -> None:
    await _run_step("seed_admin", _seed_admin())
    await _run_step("ensure_tables", _ensure_tables())
    await _run_step("ensure_employer_columns", _ensure_employer_columns())
    await _run_step("ensure_employer_tables", _ensure_employer_tables())
    await _run_step("ensure_review_tables", _ensure_review_tables())
    await _run_step("ensure_indexes", _ensure_indexes())
    await _run_step("ensure_channel_tables", _ensure_channel_tables())
    await _run_step("ensure_dm_tables", _ensure_dm_tables())
    await _run_step("ensure_analytics_tables", _ensure_analytics_tables())
    await _run_step("ensure_calendar_tables", _ensure_calendar_tables())
    await _run_step("ensure_interview_tables", _ensure_interview_tables())
    await _run_step("ensure_employer_files_table", _ensure_employer_files_table())
    await _run_step("ensure_student_portfolio_table", _ensure_student_portfolio_table())
    await _run_step("ensure_portfolio_consent_columns", _ensure_portfolio_consent_columns())
    await _run_step("ensure_token_usage_table", _ensure_token_usage_table())
    await _run_step("ensure_metrics_tables", _ensure_metrics_tables())
    await _run_step("ensure_hypotheses_table", _ensure_hypotheses_table())
    await _run_step("ensure_bot_users", _ensure_bot_users())
    await _run_step("ensure_push_tables", _ensure_push_tables())
    await _run_step("migrate_resumes_to_s3", _migrate_resumes_to_s3())
    await _run_step("ensure_pgvector", _ensure_pgvector())
    await _run_step("ensure_shop_tables", _ensure_shop_tables())
    await _run_step("ensure_telegram_ingest_tables", _ensure_telegram_ingest_tables())
    await _run_step("ensure_auth_refresh_tokens_table", _ensure_auth_refresh_tokens_table())
    await _run_step("ensure_consent_schema", _ensure_consent_schema())
    _ensure_rag_dir()


async def db_startup():
    """Serialize startup across workers via a Postgres advisory lock.

    Why: multiple uvicorn workers calling ensure_* concurrently hit
    ALTER TABLE deadlocks. The lock is released when the session closes.
    """
    async with async_session() as db:
        got = (await db.execute(
            text("SELECT pg_try_advisory_lock(:k)"),
            {"k": _STARTUP_ADVISORY_LOCK_KEY},
        )).scalar()
        if not got:
            logger.info("db_startup: another worker is initializing — waiting")
            await db.execute(
                text("SELECT pg_advisory_lock(:k)"),
                {"k": _STARTUP_ADVISORY_LOCK_KEY},
            )
        try:
            await _run_startup_steps()
        finally:
            await db.execute(
                text("SELECT pg_advisory_unlock(:k)"),
                {"k": _STARTUP_ADVISORY_LOCK_KEY},
            )
            await db.commit()
