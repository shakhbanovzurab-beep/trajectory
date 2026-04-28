# PostgreSQL backups

## Status

- Timeweb's managed Postgres has provider-side snapshots (check their
  dashboard). Treat those as insurance, not the only backup.
- We do not yet have an off-provider copy. That's what this script
  covers — a gzipped `pg_dump` pushed to S3 on another provider or to
  cold storage.

## One-shot / manual

```bash
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/trajectory \
BACKUP_DIR=/var/backups/trajectory \
bash backend/scripts/backup_pg.sh
```

Defaults:
- `BACKUP_DIR` — `/var/backups/trajectory`
- `BACKUP_RETENTION` — keeps the last 14 dumps locally
- `BACKUP_S3_TARGET` — optional; e.g. `s3://trajectory-backups/pg`

## Cron (daily 03:00 UTC)

Add to root's crontab on the deploy host:

```cron
0 3 * * * DATABASE_URL=postgresql://... \
          BACKUP_DIR=/var/backups/trajectory \
          BACKUP_S3_TARGET=s3://trajectory-backups/pg \
          /opt/trajectory/backend/scripts/backup_pg.sh \
          >> /var/log/trajectory-backup.log 2>&1
```

Pipe to a log and alert on non-zero exit (via something like
healthchecks.io or Sentry cron monitoring — not wired today).

## Restore

```bash
# Download the archive you want from S3 (or copy from $BACKUP_DIR).
aws s3 cp s3://trajectory-backups/pg/trajectory-2026-04-17-031700.sql.gz .

# Drop the current target DB (DESTRUCTIVE — only on a staging replica).
psql "$DATABASE_URL" -c 'DROP DATABASE IF EXISTS trajectory_restore;'
psql "$DATABASE_URL" -c 'CREATE DATABASE trajectory_restore;'

# Replay the dump.
gunzip -c trajectory-2026-04-17-031700.sql.gz | \
  psql "postgresql://USER:PASSWORD@HOST:5432/trajectory_restore"
```

Always restore into a **separate database name first** and verify before
swapping. A bad `--clean` restore onto prod is how you lose an evening.

## Verification drill

Monthly: pick a random backup, restore into `trajectory_restore`, run
`SELECT count(*) FROM users;` and two or three other sanity counts
against the prior day's production number. Note the result in the
team channel. Untested backups are not backups.

## Point-in-time recovery

The `pg_dump` approach above gives you nightly RPO only. For
point-in-time recovery (continuous WAL shipping), switch to a managed
service with PITR enabled or stand up `pgBackRest` — out of scope for
this sprint.
