#!/bin/sh
# Restore a backup into a database. DESTRUCTIVE for the target database: objects are dropped and recreated.
#   scripts/restore.sh backups/db-YYYYmmddTHHMMSSZ.dump [backups/files-....tar.gz]
# Target: DATABASE_URL (required). Files are extracted into STORAGE_DIR (default ./storage).
set -eu
DB_FILE="${1:?usage: restore.sh <db.dump> [files.tar.gz]}"
FILES_FILE="${2:-}"
: "${DATABASE_URL:?set DATABASE_URL to the database to restore INTO}"
echo "Restoring $DB_FILE into $(echo "$DATABASE_URL" | sed 's#//[^@]*@#//***@#')"
if [ "${CONFIRM:-}" != "yes" ]; then printf "Type 'yes' to continue: "; read -r ans; [ "$ans" = "yes" ] || exit 1; fi
pg_restore --clean --if-exists --no-owner --exit-on-error --dbname="$DATABASE_URL" "$DB_FILE"
if [ -n "$FILES_FILE" ]; then mkdir -p "${STORAGE_DIR:-./storage}" && tar -xzf "$FILES_FILE" -C "${STORAGE_DIR:-./storage}"; fi
echo "Restore complete."
