#!/bin/sh
# Entry point for the cron container. busybox crond does not pass the container environment to jobs,
# so snapshot the variables the jobs need (properly shell-quoted by `export -p`) into a root-only file.
set -eu
apk add --no-cache curl >/dev/null
umask 077
export -p | grep -E "^export (CRON_SECRET|APP_INTERNAL_URL|PG[A-Z]+|BACKUP_[A-Z_]+|STORAGE_DIR)=" > /root/cron.env
exec crond -f -l 8
