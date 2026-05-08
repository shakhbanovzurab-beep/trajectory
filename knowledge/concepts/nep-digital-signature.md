---
title: "НЭП Digital Signature for Handshakes (Russian ФЗ-63)"
aliases: [nep-signature, digital-handshake-signature, rsa-pss-handshake, electronic-signature-russia, nep-rsa]
tags: [backend, security, legal, digital-signature, side-jobs]
sources:
  - "daily/2026-05-01.md"
created: 2026-05-01
updated: 2026-05-01
---

# НЭП Digital Signature for Handshakes (Russian ФЗ-63)

The Trajectory side-jobs module implements Неквалифицированная Электронная Подпись (НЭП — Non-Qualified Electronic Signature) for digital handshakes, providing cryptographically signed, legally valid agreement confirmation per Russian Federal Law ФЗ-63 «Об электронной подписи». The НЭП tier was selected as the optimal balance between legal validity and implementation complexity for civil transactions between employers and students.

## Key Points

- **НЭП tier selected** (not КЭП/УКЭП): cryptographically signed, legally valid for civil transactions, no hardware token or КриптоПро plugin required
- **Algorithm**: RSA-PSS + SHA-256 with a server-held keypair per employer — simpler UX than КриптоПро while still satisfying ФЗ-63
- **OTP email confirmation**: employer receives email OTP to confirm signing intent, satisfying ФЗ-63's «expression of will» (волеизъявление) requirement
- **Schema additions**: `signature`, `signed_document`, `public_key_fingerprint` columns on the `DigitalHandshake` table (Alembic migration required)
- **Implementation status (2026-05-01)**: architecture planned and begun; cut off mid-implementation — handshake service rewrite, router updates, migration, and frontend OTP banner remain

## Details

Russian Federal Law ФЗ-63 recognizes three tiers of electronic signatures. КЭП (Квалифицированная ЭП) and УКЭП require accredited certificate authorities and hardware tokens (often КриптоПро), and are mandatory for government portals and tax filings — overkill for a private platform. ПЭП (Простая ЭП, simple e-signature) is just a login/password confirmation with no cryptographic signing — rejected as non-serious. НЭП sits between them: it uses genuine asymmetric cryptography (not just checksums) and is legally valid for civil transactions (commercial agreements, service confirmations) without requiring a qualified CA or hardware device. This makes НЭП the correct tier for a side-jobs handshake feature on a private labor platform.

The architecture uses a server-managed RSA keypair per employer. When an employer creates a handshake, the system generates (on demand) an RSA-2048 keypair, stores the private key encrypted at rest, and records the public key fingerprint in the handshake record. The document to be signed is a canonical JSON blob containing handshake metadata: side job ID, student ID, employer ID, timestamp, and agreed terms. The signature is computed as RSA-PSS with SHA-256 over the document hash. The `signed_document`, `signature`, and `public_key_fingerprint` fields on the `DigitalHandshake` model form a self-contained, independently verifiable record — anyone holding the employer's public key can verify the signature without querying the application.

The OTP email confirmation flow satisfies ФЗ-63's requirement for «expression of will». The employer views the handshake summary, receives a one-time password to their registered email, and enters it in the frontend OTP confirmation banner. Successful OTP entry triggers the server to compute and store the signature, transitioning the handshake to SIGNED status. This two-factor confirmation (account session + email OTP) demonstrates both identity and intent without requiring browser plugins or hardware tokens.

The implementation was cut off mid-session on 2026-05-01. Completed: architecture decision and initial planning. Outstanding: `digital_signature_service.py` with sign/verify methods, `side_job_handshake_service.py` rewrite to integrate signing, Alembic migration for the new columns, frontend `SideJobDetail` OTP confirmation banner, and a full python-doctor + security-review pass. An unresolved decision remains on private key storage: database storage (simpler, portable) vs. filesystem/secrets manager (better security posture for production). Secrets manager is preferred for production deployments where the database may be backed up or replicated.

## Related Concepts

- [[concepts/side-jobs-module]] — The handshake is part of the side-jobs digital agreement lifecycle; НЭП makes the handshake legally binding
- [[concepts/oauth-token-encryption]] — Fernet encryption for OAuth token storage at rest; same concern (private key storage at rest) applies to RSA keypairs
- [[concepts/trajectory-security-audit]] — Security patterns established during the audit (encryption at rest, server-side signing, secrets in env vars) directly apply to НЭП key management
- [[concepts/sqlalchemy-postgresql-type-mapping]] — INET column `ip` returning `IPv4Address` was the bug discovered immediately before НЭП implementation began in Session (18:17)

## Sources

- [[daily/2026-05-01.md]] — Session (18:17): User rejected IP+timestamp approach as non-serious; requested ФЗ-63-compliant НЭП; architecture decided (RSA-PSS + SHA-256, server keypair per employer, OTP email confirmation, `signature`/`signed_document`/`public_key_fingerprint` columns); implementation cut off mid-stream after architecture planning
