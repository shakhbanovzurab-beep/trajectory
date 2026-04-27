"""Envelope encryption for OAuth tokens, per-company creds, webhook secrets.

Backed by Fernet (AES-128-CBC + HMAC-SHA256 + timestamp). KEKs come from the
KMS provider (see app.services.kms_provider). Encryption uses the active KEK;
decryption tries the active one first, then retired KEKs — this is what keeps
rotation online while old ciphertexts are still in the DB.

Rotation flow:
    1. Generate a new KEK (e.g. ``Fernet.generate_key()``).
    2. Set KMS_KEK_B64=<new>, KMS_KEK_B64_PREVIOUS=<old>[,<older>...].
    3. Call ``rewrap_ciphertext(old_ct)`` for every row to re-encrypt under new.
    4. Drop the old key from KMS_KEK_B64_PREVIOUS once backfill is complete.
"""

from __future__ import annotations

import logging
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken, MultiFernet

from app.services.kms_provider import KMSProvider, get_kms_provider

logger = logging.getLogger(__name__)


def encrypt_blob(plaintext: bytes, *, provider: KMSProvider | None = None) -> bytes:
    """Encrypt ``plaintext`` under the active KEK. Returns Fernet ciphertext."""
    if plaintext is None:
        raise ValueError("encrypt_blob: plaintext must not be None")
    fernet = _active_fernet(provider)
    return fernet.encrypt(plaintext)


def decrypt_blob(ciphertext: bytes, *, provider: KMSProvider | None = None) -> bytes:
    """Decrypt ``ciphertext``, trying every KEK in rotation order."""
    if not ciphertext:
        raise ValueError("decrypt_blob: ciphertext is empty")
    multi = _rotating_fernet(provider)
    try:
        return multi.decrypt(ciphertext)
    except InvalidToken as exc:
        raise InvalidCiphertextError(
            "decrypt_blob: no KEK in rotation could decrypt the ciphertext",
        ) from exc


def encrypt_str(plaintext: str, *, provider: KMSProvider | None = None) -> bytes:
    """Convenience wrapper: encrypt a UTF-8 string to bytes."""
    return encrypt_blob(plaintext.encode("utf-8"), provider=provider)


def decrypt_str(ciphertext: bytes, *, provider: KMSProvider | None = None) -> str:
    """Convenience wrapper: decrypt to UTF-8 string."""
    return decrypt_blob(ciphertext, provider=provider).decode("utf-8")


def rewrap_ciphertext(ciphertext: bytes, *, provider: KMSProvider | None = None) -> bytes:
    """Decrypt with any rotation KEK, re-encrypt under the active one.

    Idempotent: re-calling on an already-current ciphertext yields fresh bytes
    (Fernet nonces are random) but decrypts to the same plaintext.
    """
    plaintext = decrypt_blob(ciphertext, provider=provider)
    return encrypt_blob(plaintext, provider=provider)


class InvalidCiphertextError(Exception):
    """Raised when no configured KEK can decrypt a given ciphertext."""


def _active_fernet(provider: KMSProvider | None) -> Fernet:
    keks = _fetch_keks(provider)
    return Fernet(keks[0].encode("ascii"))


def _rotating_fernet(provider: KMSProvider | None) -> MultiFernet:
    keks = _fetch_keks(provider)
    return MultiFernet([Fernet(k.encode("ascii")) for k in keks])


def _fetch_keks(provider: KMSProvider | None) -> tuple[str, ...]:
    resolved = provider or get_kms_provider()
    return resolved.get_keks().keys


@lru_cache(maxsize=1)
def generate_kek() -> str:
    """Generate a fresh Fernet key for bootstrapping/tests. Cached."""
    return Fernet.generate_key().decode("ascii")
