#!/usr/bin/env bash
#
# Nightly PostgreSQL backup for Trajectory.
#
# Writes a gzipped pg_dump into BACKUP_DIR, rotates by keeping the last
# N backups, and optionally pushes the archive to S3. Exit non-zero on
# any failure so the calling cron wrapper can alert.
#
# Usage:
#   DATABASE_URL=postgresql://... BACKUP_DIR=/var/backups/trajectory \
#     bash backup_pg.sh
#
# Restore:
#   gunzip -c trajectory-2026-04-17-031700.sql.gz | \
#     psql "$DATABASE_URL"

set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/trajectory}"
RETENTION="${BACKUP_RETENTION:-14}"
S3_TARGET="${BACKUP_S3_TARGET:-}"

mkdir -p "$BACKUP_DIR"

TS="$(date -u +'%Y-%m-%d-%H%M%S')"
DUMP="$BACKUP_DIR/trajectory-$TS.sql.gz"

echo "[$(date -u -Is)] dumping to $DUMP"

# --no-owner keeps the dump portable across deploy users.
# --no-privileges avoids role-dependent GRANTs that break on restore.
# --clean drops objects before recreating; safe for full restores.
pg_dump \
  --no-owner --no-privileges --clean \
  --format=plain \
  "$DATABASE_URL" \
  | gzip -9 > "$DUMP"

SIZE_BYTES=$(stat -c '%s' "$DUMP")
echo "[$(date -u -Is)] wrote $DUMP ($SIZE_BYTES bytes)"

if [ -n "$S3_TARGET" ]; then
  echo "[$(date -u -Is)] uploading to $S3_TARGET"
  aws s3 cp "$DUMP" "$S3_TARGET/trajectory-$TS.sql.gz"
fi

# Keep only the last $RETENTION dumps locally.
echo "[$(date -u -Is)] pruning backups older than retention $RETENTION"
ls -1t "$BACKUP_DIR"/trajectory-*.sql.gz \
  | tail -n +"$((RETENTION + 1))" \
  | xargs -r rm -v

echo "[$(date -u -Is)] done"
