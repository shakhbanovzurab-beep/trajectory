"""Envelope encryption: round-trip, rotation, bad ciphertext, missing KEK.

These tests exercise the KMS abstraction too: ``EnvKMSProvider`` reads its
keys from ``settings.kms_kek_b64`` and the optional rotation list in
``settings.kms_kek_b64_previous``. Tests mutate those via monkeypatch rather
than env vars so they don't leak across the suite.
"""

from __future__ import annotations

import pytest
from cryptography.fernet import Fernet

from app.config import settings
from app.services import crypto_service, kms_provider
from app.services.crypto_service import InvalidCiphertextError


@pytest.fixture(autouse=True)
def _configure_env_kms(monkeypatch: pytest.MonkeyPatch) -> None:
    """Reset the KMS singleton and plug in a deterministic KEK per test."""
    monkeypatch.setattr(settings, "kms_provider", "env")
    monkeypatch.setattr(settings, "kms_kek_b64", Fernet.generate_key().decode())
    monkeypatch.setattr(settings, "kms_kek_b64_previous", "")
    kms_provider.reset_kms_provider_cache()
    yield
    kms_provider.reset_kms_provider_cache()


def test_round_trip_bytes():
    ct = crypto_service.encrypt_blob(b"hello-world")
    assert ct != b"hello-world"
    assert crypto_service.decrypt_blob(ct) == b"hello-world"


def test_round_trip_utf8_string():
    ct = crypto_service.encrypt_str("пароль: sec☃ret")
    assert crypto_service.decrypt_str(ct) == "пароль: sec☃ret"


def test_invalid_ciphertext_raises():
    with pytest.raises(InvalidCiphertextError):
        crypto_service.decrypt_blob(b"not-a-fernet-token")


def test_empty_ciphertext_rejected():
    with pytest.raises(ValueError):
        crypto_service.decrypt_blob(b"")


def test_encrypting_none_rejected():
    with pytest.raises(ValueError):
        crypto_service.encrypt_blob(None)  # type: ignore[arg-type]


def test_rotation_old_ciphertext_still_decrypts(monkeypatch: pytest.MonkeyPatch):
    """After rotating KEKs, ciphertext encrypted under the old key still reads."""
    old_kek = settings.kms_kek_b64
    ct_old = crypto_service.encrypt_blob(b"secret-under-old-kek")

    new_kek = Fernet.generate_key().decode()
    monkeypatch.setattr(settings, "kms_kek_b64", new_kek)
    monkeypatch.setattr(settings, "kms_kek_b64_previous", old_kek)
    kms_provider.reset_kms_provider_cache()

    assert crypto_service.decrypt_blob(ct_old) == b"secret-under-old-kek"


def test_rewrap_produces_current_kek_ciphertext(monkeypatch: pytest.MonkeyPatch):
    """rewrap_ciphertext decrypts with any rotation key, re-encrypts under active."""
    old_kek = settings.kms_kek_b64
    ct_old = crypto_service.encrypt_blob(b"payload")

    new_kek = Fernet.generate_key().decode()
    monkeypatch.setattr(settings, "kms_kek_b64", new_kek)
    monkeypatch.setattr(settings, "kms_kek_b64_previous", old_kek)
    kms_provider.reset_kms_provider_cache()

    rewrapped = crypto_service.rewrap_ciphertext(ct_old)
    assert rewrapped != ct_old
    assert crypto_service.decrypt_blob(rewrapped) == b"payload"

    # Drop the old key: the rewrapped ciphertext must still decrypt.
    monkeypatch.setattr(settings, "kms_kek_b64_previous", "")
    kms_provider.reset_kms_provider_cache()
    assert crypto_service.decrypt_blob(rewrapped) == b"payload"


def test_missing_kek_env_raises(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(settings, "kms_kek_b64", "")
    kms_provider.reset_kms_provider_cache()
    with pytest.raises(RuntimeError, match="KMS_KEK_B64"):
        crypto_service.encrypt_blob(b"x")


def test_invalid_kek_length_raises(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(settings, "kms_kek_b64", "too-short")
    kms_provider.reset_kms_provider_cache()
    with pytest.raises(ValueError, match="invalid length"):
        crypto_service.encrypt_blob(b"x")


def test_previous_keks_comma_parsed(monkeypatch: pytest.MonkeyPatch):
    k1 = settings.kms_kek_b64
    k2 = Fernet.generate_key().decode()
    k3 = Fernet.generate_key().decode()
    monkeypatch.setattr(settings, "kms_kek_b64_previous", f"{k2}, {k3}")
    kms_provider.reset_kms_provider_cache()
    keks = kms_provider.get_kms_provider().get_keks()
    assert keks.keys == (k1, k2, k3)


def test_unknown_kms_provider_raises(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(settings, "kms_provider", "bogus")
    kms_provider.reset_kms_provider_cache()
    with pytest.raises(RuntimeError, match="Unknown KMS_PROVIDER"):
        kms_provider.get_kms_provider()
