#!/bin/sh
# Nightly backup: PostgreSQL dump (custom format) + uploaded files, with rotation.
# Uses standard PG* env vars (PGHOST, PGUSER, PGPASSWORD, PGDATABASE) or DATABASE_URL.
# Optional off-site copy: set BACKUP_RCLONE_REMOTE (e.g. "r2:fow-backups") if rclone is installed.
set -eu
BACKUP_DIR="${BACKUP_DIR:-./backups}"
STORAGE_DIR="${STORAGE_DIR:-./storage}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"
umask 077

DB_FILE="$BACKUP_DIR/db-$STAMP.dump"
if [ -n "${DATABASE_URL:-}" ]; then pg_dump --format=custom --no-owner --file="$DB_FILE" "$DATABASE_URL"
else pg_dump --format=custom --no-owner --file="$DB_FILE"; fi
pg_restore --list "$DB_FILE" >/dev/null   # verify the archive is readable

FILES_FILE="$BACKUP_DIR/files-$STAMP.tar.gz"
if [ -d "$STORAGE_DIR" ]; then tar -czf "$FILES_FILE" -C "$STORAGE_DIR" .; fi

find "$BACKUP_DIR" -name 'db-*.dump' -mtime +"$KEEP_DAYS" -delete
find "$BACKUP_DIR" -name 'files-*.tar.gz' -mtime +"$KEEP_DAYS" -delete

if [ -n "${BACKUP_RCLONE_REMOTE:-}" ] && command -v rclone >/dev/null 2>&1; then
  rclone copy "$DB_FILE" "$BACKUP_RCLONE_REMOTE/" && { [ ! -f "$FILES_FILE" ] || rclone copy "$FILES_FILE" "$BACKUP_RCLONE_REMOTE/"; }
fi
echo "$(date -u +%FT%TZ) backup ok: $DB_FILE ($(du -h "$DB_FILE" | cut -f1))"
