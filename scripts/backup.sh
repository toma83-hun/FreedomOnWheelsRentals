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

# Uploaded files: archive only when something changed since the last archive (photos are never edited
# in place, so most nights nothing changes). Saves disk space on a small server.
FILES_FILE="$BACKUP_DIR/files-$STAMP.tar.gz"
if [ -d "$STORAGE_DIR" ]; then
  FP="$(cd "$STORAGE_DIR" && find . -type f -exec ls -ln {} + 2>/dev/null | awk '{print $5, $6, $7, $8, $9}' | sort | sha256sum | cut -d' ' -f1)"
  LAST="$(ls -1 "$BACKUP_DIR"/files-*.tar.gz 2>/dev/null | sort | tail -1)"
  if [ -n "$LAST" ] && [ -f "$BACKUP_DIR/files.fingerprint" ] && [ "$(cat "$BACKUP_DIR/files.fingerprint")" = "$FP" ]; then
    FILES_FILE=""   # unchanged: the latest archive is still current
  else
    tar -czf "$FILES_FILE" -C "$STORAGE_DIR" . && echo "$FP" > "$BACKUP_DIR/files.fingerprint"
  fi
fi

# Rotation. The newest database dump and the newest files archive are ALWAYS kept, however old.
NEWEST_DB="$(ls -1 "$BACKUP_DIR"/db-*.dump 2>/dev/null | sort | tail -1)"
NEWEST_FILES="$(ls -1 "$BACKUP_DIR"/files-*.tar.gz 2>/dev/null | sort | tail -1)"
find "$BACKUP_DIR" -name 'db-*.dump' -mtime +"$KEEP_DAYS" ! -path "$NEWEST_DB" -delete
find "$BACKUP_DIR" -name 'files-*.tar.gz' -mtime +"$KEEP_DAYS" ! -path "$NEWEST_FILES" -delete

if [ -n "${BACKUP_RCLONE_REMOTE:-}" ] && command -v rclone >/dev/null 2>&1; then
  # Bounded memory on a small server: 2 parallel transfers with 8 MB buffers (override with BACKUP_RCLONE_FLAGS).
  RF="${BACKUP_RCLONE_FLAGS:---transfers 2 --buffer-size 8M}"
  # shellcheck disable=SC2086
  if rclone copy $RF "$DB_FILE" "$BACKUP_RCLONE_REMOTE/" && { [ -z "$FILES_FILE" ] || rclone copy $RF "$FILES_FILE" "$BACKUP_RCLONE_REMOTE/"; }; then
    echo "$(date -u +%FT%TZ) off-site copy ok: $BACKUP_RCLONE_REMOTE"
  else
    echo "$(date -u +%FT%TZ) ERROR: off-site copy FAILED (local backup is intact)" >&2; exit 1
  fi
elif [ -n "${BACKUP_RCLONE_REMOTE:-}" ]; then
  echo "$(date -u +%FT%TZ) WARNING: BACKUP_RCLONE_REMOTE is set but rclone is missing; NO off-site copy was made" >&2
fi
echo "$(date -u +%FT%TZ) backup ok: $DB_FILE ($(du -h "$DB_FILE" | cut -f1)), files: ${FILES_FILE:-unchanged}"
