"""KMS abstraction: fetch Key Encryption Keys (KEKs) for envelope encryption.

Two implementations:
- EnvKMSProvider: dev/staging. KEK(s) live in env vars (KMS_KEK_B64 + optional
  KMS_KEK_B64_PREVIOUS for rotation overlap). Zero external dependencies.
- VaultKMSProvider: prod. Fetches KEK from HashiCorp Vault KV-v2 with short TTL
  caching. Falls back to env if Vault is unreachable *and* env has a KEK set,
  so we never deadlock a running app on a transient Vault outage.

KEKs are Fernet keys (32 raw bytes, base64url-encoded to 44 chars). Rotation
is expressed as an ordered list: head = active (used for encryption), tail =
retired but still valid for decrypt.
"""

from __future__ import annotations

import abc
import logging
import time
from dataclasses import dataclass

from app.config import settings

logger = logging.getLogger(__name__)

_FERNET_KEY_LEN = 44  # base64url-encoded 32 bytes
_VAULT_CACHE_TTL = 60  # seconds


@dataclass(frozen=True)
class KekMaterial:
    """An ordered tuple of Fernet keys. keys[0] = active for encryption."""

    keys: tuple[str, ...]

    def __post_init__(self) -> None:
        if not self.keys:
            raise ValueError("KMS returned no KEKs")
        for key in self.keys:
            if len(key) != _FERNET_KEY_LEN:
                raise ValueError(
                    f"KEK has invalid length {len(key)}, expected {_FERNET_KEY_LEN}",
                )


class KMSProvider(abc.ABC):
    """Fetches current + retired KEKs. Implementations must be side-effect-safe."""

    @abc.abstractmethod
    def get_keks(self) -> KekMaterial:
        """Return active KEK plus any still-valid retired KEKs for decrypt fallback."""


class EnvKMSProvider(KMSProvider):
    """KEKs from environment variables. Intended for dev/staging."""

    def get_keks(self) -> KekMaterial:
        primary = settings.kms_kek_b64
        if not primary:
            raise RuntimeError(
                "EnvKMSProvider: KMS_KEK_B64 is not set; cannot encrypt/decrypt secrets",
            )
        previous = _parse_previous_keks(settings.kms_kek_b64_previous)
        return KekMaterial(keys=(primary, *previous))


class VaultKMSProvider(KMSProvider):
    """KEKs from HashiCorp Vault KV-v2. Caches result for _VAULT_CACHE_TTL sec.

    Vault secret schema (at settings.vault_kek_path):
        data.current: <fernet_key_b64>
        data.previous: [<fernet_key_b64>, ...]  # optional
    """

    def __init__(self) -> None:
        self._cache: tuple[float, KekMaterial] | None = None

    def get_keks(self) -> KekMaterial:
        cached = self._cache
        if cached and cached[0] > time.time():
            return cached[1]
        try:
            material = self._fetch_from_vault()
        except Exception as exc:  # noqa: BLE001
            logger.warning("Vault KEK fetch failed, falling back to env: %s", exc)
            material = EnvKMSProvider().get_keks()
        self._cache = (time.time() + _VAULT_CACHE_TTL, material)
        return material

    def _fetch_from_vault(self) -> KekMaterial:
        if not settings.vault_addr or not settings.vault_token:
            raise RuntimeError("Vault provider requires VAULT_ADDR and VAULT_TOKEN")
        import hvac  # lazy import so dev deployments without hvac still boot

        client = hvac.Client(url=settings.vault_addr, token=settings.vault_token)
        mount, path = _split_kv_path(settings.vault_kek_path)
        resp = client.secrets.kv.v2.read_secret_version(
            mount_point=mount, path=path, raise_on_deleted_version=True,
        )
        data = resp["data"]["data"]
        current = data.get("current", "")
        previous = data.get("previous", []) or []
        return KekMaterial(keys=(current, *previous))


def _parse_previous_keks(raw: str) -> tuple[str, ...]:
    """Split comma-separated retired KEKs; ignore blanks."""
    if not raw:
        return ()
    return tuple(part.strip() for part in raw.split(",") if part.strip())


def _split_kv_path(path: str) -> tuple[str, str]:
    """Split 'mount/data/sub/key' into (mount, 'sub/key') for KV-v2."""
    segments = path.strip("/").split("/", 2)
    if len(segments) < 3 or segments[1] != "data":
        raise RuntimeError(
            f"vault_kek_path must look like 'mount/data/sub/key', got: {path}",
        )
    return segments[0], segments[2]


_provider_cache: KMSProvider | None = None


def get_kms_provider() -> KMSProvider:
    """Return the configured KMS provider (cached singleton)."""
    global _provider_cache
    if _provider_cache is not None:
        return _provider_cache
    kind = (settings.kms_provider or "env").lower()
    if kind == "vault":
        _provider_cache = VaultKMSProvider()
    elif kind == "env":
        _provider_cache = EnvKMSProvider()
    else:
        raise RuntimeError(f"Unknown KMS_PROVIDER: {kind!r}")
    return _provider_cache


def reset_kms_provider_cache() -> None:
    """Test hook: drop the cached provider so tests can swap settings."""
    global _provider_cache
    _provider_cache = None
