# Secrets rotation

| Secret | Cadence | Owner |
|---|---|---|
| `KMS_KEK_B64` (Fernet KEK) | 12 months | Platform on-call |
| OAuth `client_secret` (Google/Microsoft/Zoom/Yandex) | 6 months or on leak | Integrations owner |
| `JWT_SECRET_KEY` | Only on suspected leak | Security lead |
| Mailgun API key | 12 months | Integrations owner |
| Telegram bot token | Only on leak | Integrations owner |

## KEK rotation

KEKs wrap the data-encryption keys stored with each OAuth token / webhook
secret. Rotation is online — ciphertext encrypted under the old KEK still
decrypts while both keys live in env.

```bash
# 1. Mint the new KEK
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

# 2. Roll config (both old and new live side-by-side for the overlap window)
KMS_KEK_B64=<new>
KMS_KEK_B64_PREVIOUS=<old>

# 3. Run the rewrap script (Phase 1 ships the building blocks; see
#    crypto_service.rewrap_ciphertext). A one-off maintenance script
#    iterates OAuthAccount / CompanyProfile / OutboundWebhook rows.

# 4. Once the backfill is complete, drop the old KEK
KMS_KEK_B64=<new>
KMS_KEK_B64_PREVIOUS=
```

Record the operation by inserting a row into `kek_versions`:
```sql
INSERT INTO kek_versions(version, kid) VALUES (<n>, '<sha256-prefix>');
```

## OAuth client_secret rotation

Google / Microsoft let you add a *second* secret without invalidating the
first — that's the overlap window. Process:

1. Azure / Google console → Add new secret, write both into `.env` as
   `*_CLIENT_SECRET` (new) and `*_CLIENT_SECRET_PREVIOUS` (old).
2. Deploy; verify refresh success rate holds.
3. Delete the old secret in the vendor console, drop `*_PREVIOUS` env.

Trajectory treats env as single-secret today — until the rotation helper lands,
plan a 5-minute rolling restart instead.
