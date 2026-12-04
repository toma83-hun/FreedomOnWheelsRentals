#!/usr/bin/env bash
# Test-only environment for the scale-to-zero harness. All secrets here are throwaway test values.
set -euo pipefail
P="$(cd "$(dirname "$0")/../.." && pwd)"; C="$P/tests/cloud"; H="${HARNESS_DIR:-$P/test-results/cloud}"; mkdir -p "$H"
BASE="${HARNESS_PG:-postgres://fow:fow_dev_password@localhost:5432}"   # local dev Postgres (never production)
# Neon stand-in: a separate database cloned from the seeded dev database.
psql "$BASE/postgres" -qc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('fow','fow_cloud') AND pid<>pg_backend_pid()" >/dev/null
psql "$BASE/postgres" -qc "DROP DATABASE IF EXISTS fow_cloud" -c "CREATE DATABASE fow_cloud TEMPLATE fow"
# R2 stand-in: empty bucket, then the existing local files copied in (the same one-time step as a VPS -> R2 move).
docker exec s3emu sh -c 'rm -rf /data/fow-files /data/fow-files-restore && mkdir -p /data/fow-files'
docker restart s3emu >/dev/null   # rclone serve s3 caches listings: restart after changing its disk directly
for i in $(seq 50); do curl -s -o /dev/null http://127.0.0.1:9100/ && break; sleep 0.2; done
RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Other RCLONE_CONFIG_R2_ENDPOINT=http://127.0.0.1:9100 \
RCLONE_CONFIG_R2_ACCESS_KEY_ID=testkey RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=testsecret0000000000 RCLONE_CONFIG_R2_FORCE_PATH_STYLE=true \
  rclone copy "$P/storage" r2:fow-files --exclude .gitkeep -q
rnd() { node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"; }
umask 022; rm -f $H/app.env
cat > $H/app.env <<EOF
# Throwaway test secrets for the scale-to-zero harness (never used anywhere else)
DATABASE_URL=$BASE/fow_cloud
APP_SECRET=$(rnd)
APP_URL=http://localhost:8787
SITE_MODE=preview
PAYMENTS_MODE=simulated
ALLOW_LIVE_PAYMENTS=no
REQUIRE_ADMIN_MFA=no
STRIPE_WEBHOOK_SECRET=whsec_s2z_test_only_0000000000000000
CRON_SECRET=$(rnd)
PROXY_SHARED_SECRET=$(rnd)
S3_ENDPOINT=http://127.0.0.1:9100
S3_BUCKET=fow-files
S3_ACCESS_KEY_ID=testkey
S3_SECRET_ACCESS_KEY=testsecret0000000000
SMTP_HOST=127.0.0.1
SMTP_PORT=2525
SMTP_USER=resend
SMTP_PASS=re_test_only_not_a_key
EMAIL_FROM="FreedomOnWheels Test <bookings@example.test>"
OWNER_ALERT_EMAIL=owner@example.test
EOF
chmod 444 $H/app.env   # Cloud Run mounts secret files read-only and readable by the container's user
: > $H/mail.jsonl
pkill -f "$C/smtp-sink.cjs" || true; pkill -f "$C/front.mjs" || true
(HARNESS_DIR="$H" nohup node "$C/smtp-sink.cjs" > "$H/smtp.log" 2>&1 &)
PROXY_SHARED_SECRET=$(grep ^PROXY_SHARED_SECRET= $H/app.env | cut -d= -f2)
(ORIGIN=http://127.0.0.1:8080 PROXY_SHARED_SECRET=$PROXY_SHARED_SECRET nohup node "$C/front.mjs" > "$H/front.log" 2>&1 &)
sleep 1; cat $H/smtp.log $H/front.log
