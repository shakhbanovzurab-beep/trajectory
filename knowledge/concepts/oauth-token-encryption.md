---
title: "OAuth Token Encryption (Fernet/KMS)"
aliases: [kms-kek, fernet-encryption, oauth-token-storage, kms-kek-b64]
tags: [security, backend, oauth, encryption, integrations]
sources:
  - "daily/2026-04-24.md"
created: 2026-04-24
updated: 2026-04-24
---

# OAuth Token Encryption (Fernet/KMS)

Trajectory encrypts OAuth access and refresh tokens at rest using Fernet symmetric encryption, with the key managed via a KMS (Key Management Service) abstraction. The encryption key is provided via the `KMS_KEK_B64` environment variable (Key Encryption Key, base64-encoded). A `KMS_PROVIDER=env` setting selects the local environment-based key provider suitable for dev/staging, with the architecture supporting future migration to cloud KMS providers (AWS KMS, GCP KMS).

## Key Points

- OAuth tokens are encrypted via Fernet before storage in the `oauth_accounts` table — plaintext tokens never persist in the database
- The encryption key (`KMS_KEK_B64`) is a base64-encoded Fernet key generated via `Fernet.generate_key()`
- `KMS_PROVIDER=env` selects local key management (reads key from env var); designed to support cloud KMS in the future
- Missing `KMS_KEK_B64` causes `Internal Server Error` on OAuth callback — the error is not caught with a clear message, requiring debugging the full callback chain
- The key must be present in both `.env` and explicitly propagated via `docker-compose.yml` to reach the application container

## Details

The Fernet encryption layer was added as part of the OAuth integrations framework. When a user completes an OAuth flow (e.g., linking their GitHub account), the callback endpoint receives an access token (and optionally a refresh token) from the provider. Before storing these tokens in the `oauth_accounts` database table, the system encrypts them using `cryptography.fernet.Fernet` with the `KMS_KEK_B64` key. On retrieval, tokens are decrypted just before use in API calls.

This approach follows the principle of encryption at rest: even if the database is compromised, the attacker obtains only ciphertext. The Fernet scheme provides authenticated encryption (AES-128-CBC + HMAC-SHA256), preventing both decryption without the key and undetected tampering. The base64 encoding of the key (`KMS_KEK_B64`) is a Fernet convention — `Fernet.generate_key()` produces a URL-safe base64-encoded 32-byte key natively.

The `KMS_PROVIDER` abstraction exists to support different key management strategies across environments. In development and staging, `KMS_PROVIDER=env` reads the key directly from the environment variable. In production, this could be swapped for `KMS_PROVIDER=aws` or `KMS_PROVIDER=gcp`, where the key is fetched from a cloud KMS service at startup, providing hardware-backed key protection and audit logging. The abstraction layer means the application code uses the same encrypt/decrypt interface regardless of where the key comes from.

A deployment lesson from 2026-04-24: the `KMS_KEK_B64` variable was initially missing from the production `.env` file, causing three consecutive OAuth callback failures with Internal Server Error. The debugging chain was: (1) `oauth_accounts` table did not exist (migration not applied), (2) after migration, encryption key not found, (3) key added to `.env` but docker-compose was not configured to propagate it to the container. Each failure produced a generic 500 error, requiring server-side log inspection to diagnose. See [[concepts/deployment-env-propagation]] for the full debugging sequence.

## Related Concepts

- [[concepts/github-oauth-provider]] - One of the OAuth providers whose tokens are encrypted with this scheme
- [[concepts/trajectory-security-audit]] - Token encryption follows the security audit's principle of not storing secrets in plaintext
- [[concepts/integrations-foundation]] - The 5-phase integrations system that uses this encryption for all provider tokens
- [[concepts/deployment-env-propagation]] - The three-failure debugging chain caused by missing KMS_KEK_B64

## Sources

- [[daily/2026-04-24.md]] - Session (22:20): OAuth tokens encrypted via Fernet with KMS_KEK_B64; KMS_PROVIDER=env for dev/staging; three callback failures from missing key/migration/env propagation
