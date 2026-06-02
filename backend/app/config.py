from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = ""
    # Read-only student DB for LMS SQL step exercises. Set to a
    # PostgreSQL URL with a low-privilege account, e.g.
    # postgresql+asyncpg://student:PASS@host:5432/student
    lms_student_database_url: str = ""
    hh_token: str = ""
    hh_base_url: str = "https://api.hh.ru"
    deepseek_api_key: str = ""
    deepseek_base_url: str = "https://api.deepseek.com"
    parse_interval_hours: int = 6
    flaresolverr_url: str = "http://flaresolverr:8191"
    log_level: str = "INFO"
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    redis_url: str = "redis://localhost:6379/0"

    # Neural recsys microservice (two-tower + GNN). Falls back to the legacy
    # pgvector + construction_signals path when disabled/unreachable.
    recsys_url: str = "http://recsys:8500"
    recsys_enabled: bool = False  # enable via env only after the recsys service is live
    recsys_timeout_ms: int = 250
    recsys_admin_token: str = ""

    s3_endpoint_url: str = ""
    s3_access_key: str = ""
    s3_secret_key: str = ""
    s3_bucket: str = ""
    s3_region: str = "ru-1"
    s3_resume_prefix: str = "dh-resume"
    s3_public_url: str = ""
    s3_legacy_bucket: str = ""

    openai_api_key: str = ""

    timeweb_api_token: str = ""
    timeweb_base_url: str = "https://api.timeweb.cloud"

    hh_oauth_client_id: str = ""
    hh_oauth_client_secret: str = ""
    hh_oauth_redirect_uri: str = "https://x-trajectory.ru/auth/hh/callback"

    # Universal OAuth (Phase 2): Google / Microsoft / Yandex
    google_oauth_client_id: str = ""
    google_oauth_client_secret: str = ""
    google_oauth_redirect_uri: str = "https://x-trajectory.ru/api/integrations/oauth/google/callback"

    microsoft_oauth_client_id: str = ""
    microsoft_oauth_client_secret: str = ""
    microsoft_oauth_tenant: str = "common"  # "common" | "organizations" | tenant-id
    microsoft_oauth_redirect_uri: str = "https://x-trajectory.ru/api/integrations/oauth/microsoft/callback"

    yandex_oauth_client_id: str = ""
    yandex_oauth_client_secret: str = ""
    yandex_oauth_redirect_uri: str = "https://x-trajectory.ru/api/integrations/oauth/yandex/callback"

    github_oauth_client_id: str = ""
    github_oauth_client_secret: str = ""
    github_oauth_redirect_uri: str = "https://x-trajectory.ru/api/integrations/oauth/github/callback"

    # Phase 4: conferencing + transactional email
    zoom_client_id: str = ""
    zoom_client_secret: str = ""
    zoom_redirect_uri: str = "https://x-trajectory.ru/api/integrations/oauth/zoom/callback"

    mailgun_api_key: str = ""
    mailgun_domain: str = ""
    mailgun_region: str = "eu"  # "eu" or "us"
    mailgun_webhook_signing_key: str = ""
    default_from_email: str = "noreply@x-trajectory.ru"

    telegram_bot_token: str = ""
    telegram_webhook_secret: str = ""
    telegram_vacancy_channel_id: int = 0
    telegram_vacancy_ttl_days: int = 90

    livekit_api_key: str = ""
    livekit_api_secret: str = ""
    livekit_url: str = "wss://x-trajectory.ru/livekit/"

    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_contact_email: str = "admin@x-trajectory.ru"

    # Yandex SmartCaptcha — server-side validation secret
    yandex_smartcaptcha_secret: str = ""

    tbank_terminal_key: str = ""
    tbank_secret_key: str = ""
    tbank_test_mode: bool = False

    cdek_client_id: str = ""
    cdek_client_secret: str = ""
    jwt_secret_key: str = ""
    enable_docs: bool = False

    cdek_test_mode: bool = True
    shop_sender_city_code: int = 44  # Moscow
    shop_default_weight: int = 500  # grams

    # Observability
    environment: str = "development"
    release_version: str = ""
    sentry_dsn: str = ""
    sentry_traces_sample_rate: float = 0.1
    log_format: str = "plain"  # "plain" for dev, "json" for prod
    export_metrics: bool = False

    # KMS (envelope encryption for OAuth tokens, per-company creds, webhook secrets)
    # kms_provider: "env" (dev, KEK from KMS_KEK_B64) or "vault" (prod, HashiCorp Vault)
    kms_provider: str = "env"
    kms_kek_b64: str = ""  # base64url-encoded Fernet key (44 chars); primary KEK for env provider
    kms_kek_b64_previous: str = ""  # comma-separated previous KEKs, still honored for decrypt during rotation
    vault_addr: str = ""
    vault_token: str = ""
    vault_kek_path: str = "secret/data/trajectory/kek"  # KV-v2 path where KEK lives

    # DaData (Phase 0: INN auto-fill for construction employer onboarding)
    dadata_api_key: str = ""
    dadata_secret_key: str = ""
    dadata_base_url: str = "https://suggestions.dadata.ru/suggestions/api/4_1/rs"

    # Yandex Cloud — bootstrap values for cloud_provider_config (copied to DB
    # on first start if the table row is empty). Edits via admin panel.
    yc_cloud_id: str = ""
    yc_folder_id: str = ""
    yc_s3_endpoint: str = ""
    yc_s3_region: str = ""
    yc_s3_access_key: str = ""
    yc_s3_secret_key: str = ""
    yc_s3_main_bucket: str = ""
    yc_s3_portfolio_bucket: str = ""
    yc_s3_employer_bucket: str = ""
    yc_s3_public_url: str = ""
    yc_master_sa_id: str = ""
    yc_master_sa_key_file: str = ""
    yc_iam_endpoint: str = ""
    yc_valkey_url: str = ""
    yc_pg_host: str = ""
    yc_pg_port: int = 6432
    yc_pg_database: str = ""
    yc_pg_user: str = ""
    yc_pg_password: str = ""
    yc_ca_file: str = ""

    @field_validator("vapid_private_key")
    @classmethod
    def decode_pem_newlines(cls, v: str) -> str:
        return v.replace("\\n", "\n")

    @property
    def telegram_bot_id(self) -> str:
        """Numeric bot ID — the prefix of the bot token before the colon."""
        return self.telegram_bot_token.split(":", 1)[0]

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


settings = Settings()
