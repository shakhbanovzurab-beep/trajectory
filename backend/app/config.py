"""Настройки приложения. Источник — переменные окружения (см. `.env.example`)."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

    env: str = Field(default="development", alias="TRAEKTORIA_ENV")
    debug: bool = Field(default=True, alias="TRAEKTORIA_DEBUG")
    frontend_url: str = Field(default="http://localhost:5173", alias="TRAEKTORIA_FRONTEND_URL")
    api_url: str = Field(default="http://localhost:8000", alias="TRAEKTORIA_API_URL")

    database_url: str = Field(alias="DATABASE_URL")
    database_ssl: str = Field(default="off", alias="DATABASE_SSL")
    db_schema: str = Field(default="public", alias="DB_SCHEMA")
    db_pool_size: int = Field(default=20, alias="DB_POOL_SIZE")
    db_max_overflow: int = Field(default=20, alias="DB_MAX_OVERFLOW")
    db_pool_recycle: int = Field(default=1800, alias="DB_POOL_RECYCLE")
    db_pool_timeout: int = Field(default=10, alias="DB_POOL_TIMEOUT")

    redis_url: str = Field(default="redis://redis:6379/0", alias="REDIS_URL")

    jwt_secret_key: str = Field(alias="JWT_SECRET_KEY")
    access_token_expire_minutes: int = Field(default=10080, alias="ACCESS_TOKEN_EXPIRE_MINUTES")
    refresh_token_expire_days: int = Field(default=30, alias="REFRESH_TOKEN_EXPIRE_DAYS")
    admin_password: str = Field(default="change-me", alias="ADMIN_PASSWORD")

    s3_endpoint_url: str = Field(default="", alias="S3_ENDPOINT_URL")
    s3_access_key: str = Field(default="", alias="S3_ACCESS_KEY")
    s3_secret_key: str = Field(default="", alias="S3_SECRET_KEY")
    s3_bucket: str = Field(default="traektoria", alias="S3_BUCKET")
    s3_region: str = Field(default="ru-1", alias="S3_REGION")
    s3_public_url: str = Field(default="", alias="S3_PUBLIC_URL")
    s3_isolation: str = Field(default="bucket", alias="S3_ISOLATION")
    s3_encryption_key: str = Field(default="", alias="S3_ENCRYPTION_KEY")

    timeweb_api_token: str = Field(default="", alias="TIMEWEB_API_TOKEN")
    timeweb_base_url: str = Field(default="https://api.timeweb.cloud", alias="TIMEWEB_BASE_URL")
    timeweb_preset_id: int = Field(default=2669, alias="TIMEWEB_PRESET_ID")

    smtp_host: str = Field(default="", alias="SMTP_HOST")
    smtp_port: int = Field(default=465, alias="SMTP_PORT")
    smtp_user: str = Field(default="", alias="SMTP_USER")
    smtp_password: str = Field(default="", alias="SMTP_PASSWORD")
    smtp_from: str = Field(default="", alias="SMTP_FROM")

    mailgun_api_key: str = Field(default="", alias="MAILGUN_API_KEY")
    mailgun_domain: str = Field(default="", alias="MAILGUN_DOMAIN")
    mailgun_region: str = Field(default="eu", alias="MAILGUN_REGION")
    mailgun_from: str = Field(default="", alias="MAILGUN_FROM")

    log_level: str = Field(default="INFO", alias="LOG_LEVEL")
    sentry_dsn: str = Field(default="", alias="SENTRY_DSN")
    prometheus_enabled: bool = Field(default=True, alias="PROMETHEUS_ENABLED")

    yandex_client_id: str = Field(default="", alias="YANDEX_CLIENT_ID")
    yandex_client_secret: str = Field(default="", alias="YANDEX_CLIENT_SECRET")
    yandex_redirect_uri: str = Field(default="", alias="YANDEX_REDIRECT_URI")

    github_client_id: str = Field(default="", alias="GITHUB_CLIENT_ID")
    github_client_secret: str = Field(default="", alias="GITHUB_CLIENT_SECRET")
    github_redirect_uri: str = Field(default="", alias="GITHUB_REDIRECT_URI")


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
