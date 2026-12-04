#!/usr/bin/env bash
# Restore an encrypted backup made by scripts/cloud-backup.sh. DESTRUCTIVE for the target.
#
#   scripts/cloud-restore.sh db    <db-....dump.gpg | remote:path/db-....dump.gpg>      -> into DATABASE_URL
#   scripts/cloud-restore.sh files <files-....tar.gz.gpg | remote:path/...>  <rclone-destination, e.g. r2:fow-files>
#   scripts/cloud-restore.sh latest-db                                                  -> newest db backup in BACKUP_REMOTE
#
# Needs BACKUP_PASSPHRASE. Practise on a NEW, empty Neon branch or database first; switch the app over only after
# checking the result (see docs/CLOUD-DEPLOYMENT.md "Recovery").
set -euo pipefail
: "${BACKUP_PASSPHRASE:?set BACKUP_PASSPHRASE}"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
dec() { gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt -o "$2" "$1" 3<<<"$BACKUP_PASSPHRASE"; }
fetch() { # local path or rclone remote path -> local file
  if [ -f "$1" ]; then echo "$1"; else rclone copyto "$1" "$WORK/in.gpg"; echo "$WORK/in.gpg"; fi
}

case "${1:-}" in
latest-db)
  : "${BACKUP_REMOTE:?}"
  NEWEST="$(rclone lsf --files-only "$BACKUP_REMOTE/db/" | grep -E '^db-.*\.dump\.gpg$' | sort | tail -1)"
  [ -n "$NEWEST" ] || { echo "no database backups found in $BACKUP_REMOTE/db/"; exit 1; }
  exec "$0" db "$BACKUP_REMOTE/db/$NEWEST"
  ;;
db)
  SRC="$(fetch "${2:?usage: cloud-restore.sh db <backup>}")"
  dec "$SRC" "$WORK/db.dump"
  pg_restore --list "$WORK/db.dump" >/dev/null
  "$(dirname "$0")/restore.sh" "$WORK/db.dump"
  ;;
files)
  SRC="$(fetch "${2:?usage: cloud-restore.sh files <backup> <destination>}")"
  DEST="${3:?usage: cloud-restore.sh files <backup> <rclone destination>}"
  dec "$SRC" "$WORK/files.tar.gz"
  mkdir -p "$WORK/files" && tar -xzf "$WORK/files.tar.gz" -C "$WORK/files"
  echo "Restoring $(find "$WORK/files" -type f | wc -l) files into $DEST (existing files with the same name are replaced)"
  if [ "${CONFIRM:-}" != "yes" ]; then printf "Type 'yes' to continue: "; read -r ans; [ "$ans" = "yes" ] || exit 1; fi
  rclone copy "$WORK/files" "$DEST" --transfers 2
  echo "Files restored."
  ;;
*) sed -n '2,10p' "$0"; exit 1 ;;
esac
