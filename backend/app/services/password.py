"""Хеширование паролей через bcrypt.

Sync-вызовы bcrypt уносим в thread-pool: hash/verify ~200ms на CPU и без
to_thread они блокируют event loop FastAPI. Cost factor 10 — компромисс
между скоростью (~50ms) и стойкостью (на железе 2026 ещё достаточно).
"""

import asyncio

import bcrypt

_BCRYPT_ROUNDS = 10


def hash_password_sync(password: str) -> str:
    salt = bcrypt.gensalt(rounds=_BCRYPT_ROUNDS)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password_sync(password: str, password_hash: str) -> bool:
    if not password_hash:
        return False
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


async def hash_password(password: str) -> str:
    return await asyncio.to_thread(hash_password_sync, password)


async def verify_password(password: str, password_hash: str) -> bool:
    return await asyncio.to_thread(verify_password_sync, password, password_hash)
