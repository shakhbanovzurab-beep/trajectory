import os
import ssl
from pathlib import Path

from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine, AsyncSession
from sqlalchemy.orm import DeclarativeBase

from app.config import settings

# SSL context for DB connection. Skipped when DATABASE_SSL=off so tests and
# local dev can talk to a plain Postgres without juggling certificates.
_ca_cert = Path(__file__).resolve().parent.parent / "ca.crt"
_ssl_enabled = os.environ.get("DATABASE_SSL", "auto").lower() != "off"
_connect_args: dict = {}
if _ssl_enabled and _ca_cert.exists():
    _ssl_ctx = ssl.create_default_context(cafile=str(_ca_cert))
    _connect_args["ssl"] = _ssl_ctx

_connect_args.setdefault("timeout", 10)
engine = create_async_engine(
    settings.database_url,
    echo=False,
    pool_size=10,
    max_overflow=20,
    pool_pre_ping=True,
    pool_recycle=300,
    connect_args=_connect_args,
    pool_timeout=10,
)
async_session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db():
    async with async_session() as session:
        yield session
