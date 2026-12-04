#!/usr/bin/env bash
# Independent, encrypted backups for the Cloud Run deployment (Neon database + R2 files).
# Runs nightly in GitHub Actions (.github/workflows/backup.yml) or from any computer with
# pg_dump (version >= the database's), gpg and rclone.
#
# Independent means stored at a DIFFERENT company from both Neon and Cloudflare R2 (recommended: Backblaze B2,
# free first 10 GB), and encrypted before upload, so the backup provider cannot read customer data.
#
# Required environment:
#   DATABASE_URL        Neon connection string (read-only role recommended)
#   BACKUP_REMOTE       rclone destination, e.g.  b2:fow-backups/fow
#   BACKUP_PASSPHRASE   long random passphrase for gpg (AES-256). Keep a copy OFFLINE: without it backups are unreadable.
# Optional:
#   FILES_SOURCE        rclone source for uploaded files, e.g.  r2:fow-files   (omit to skip files)
#   BACKUP_KEEP_DAYS    days to keep (default 14). The newest database and files backups are never deleted.
#   rclone remotes are configured with RCLONE_CONFIG_<NAME>_* environment variables (see docs/CLOUD-DEPLOYMENT.md).
set -euo pipefail
: "${DATABASE_URL:?}" "${BACKUP_REMOTE:?}" "${BACKUP_PASSPHRASE:?}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
log() { echo "$(date -u +%FT%TZ) $*"; }
enc() { gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 -o "$2" "$1" 3<<<"$BACKUP_PASSPHRASE"; }
RF=(--transfers 2 --retries 3 --low-level-retries 5)

# ---- database ---------------------------------------------------------------------------------------------
DB="$WORK/db-$TS.dump"
pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$DB"
pg_restore --list "$DB" >/dev/null                             # the dump must be readable before we keep it
TABLES=$(pg_restore --list "$DB" | grep -c " TABLE DATA " || true)
enc "$DB" "$DB.gpg"
rclone copyto "$DB.gpg" "$BACKUP_REMOTE/db/db-$TS.dump.gpg" "${RF[@]}"
# Verify the upload landed with the right size.
REMOTE_SIZE=$(rclone lsjson "$BACKUP_REMOTE/db/db-$TS.dump.gpg" | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["Size"])')
[ "$REMOTE_SIZE" = "$(stat -c %s "$DB.gpg")" ] || { log "ERROR: uploaded database backup size mismatch"; exit 1; }
log "database backup ok: db-$TS.dump.gpg ($(du -h "$DB.gpg" | cut -f1), $TABLES tables with data)"

# ---- files (only when something changed) ------------------------------------------------------------------
FILES_STATUS="skipped (FILES_SOURCE not set)"
if [ -n "${FILES_SOURCE:-}" ]; then
  FP="$(rclone lsf -R --files-only --format "psm" "$FILES_SOURCE" | sort | sha256sum | cut -c1-64)"
  LAST="$(rclone cat "$BACKUP_REMOTE/files/fingerprint" 2>/dev/null || true)"
  if [ "$FP" != "$LAST" ]; then
    mkdir -p "$WORK/files"
    rclone copy "$FILES_SOURCE" "$WORK/files" "${RF[@]}"
    N=$(find "$WORK/files" -type f | wc -l)
    tar -czf "$WORK/files-$TS.tar.gz" -C "$WORK/files" .
    enc "$WORK/files-$TS.tar.gz" "$WORK/files-$TS.tar.gz.gpg"
    rclone copyto "$WORK/files-$TS.tar.gz.gpg" "$BACKUP_REMOTE/files/files-$TS.tar.gz.gpg" "${RF[@]}"
    printf '%s' "$FP" | rclone rcat "$BACKUP_REMOTE/files/fingerprint"
    FILES_STATUS="new archive files-$TS.tar.gz.gpg ($N files)"
  else
    FILES_STATUS="unchanged since last archive"
  fi
fi
log "files: $FILES_STATUS"

# ---- rotation: delete backups older than KEEP_DAYS, never the newest of each kind ---------------------------
CUTOFF="$(date -u -d "-${KEEP_DAYS} days" +%Y%m%dT%H%M%SZ)"
for kind in db files; do
  mapfile -t names < <(rclone lsf --files-only "$BACKUP_REMOTE/$kind/" 2>/dev/null | grep -E "^${kind}-[0-9]{8}T[0-9]{6}Z\." | sort)
  [ "${#names[@]}" -gt 1 ] || continue
  for n in "${names[@]:0:${#names[@]}-1}"; do
    stamp="${n#${kind}-}"; stamp="${stamp%%.*}"
    if [[ "$stamp" < "$CUTOFF" ]]; then rclone deletefile "$BACKUP_REMOTE/$kind/$n" && log "rotated out $kind/$n"; fi
  done
done
log "backup complete"
