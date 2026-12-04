# Deployment, operations and rollback

> Nothing has been deployed. These are instructions for when the owner decides to proceed.

## Recommended hosting (target: $5–6/month server)
**One 1 vCPU / 1 GB RAM / 25 GB SSD Linux server running Docker Compose**: app, PostgreSQL 16, Caddy (automatic HTTPS) and a cron/backup container.
The stack was measured on exactly that budget (HOSTING.md). Re-check prices before purchase.

Why not serverless free tiers: Vercel Hobby is non-commercial only, and serverless needs a separately hosted Postgres plus a cron service. One server keeps cost flat and data in one place.

## Server preparation (once)
```bash
# Ubuntu 24.04 LTS, Docker Engine + compose plugin, SSH keys only, firewall allows 22/80/443 only
# 1 GB swapfile as a safety net (measured peaks fit in RAM without it)
sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf && sudo sysctl --system
```

## First deployment
**Do not build images on the 1 GB server** (a build needs about 2 GB RAM). Build on your computer and ship them:
```bash
# on YOUR computer, in the repository
INCLUDE_TOOLS=1 scripts/ship-images.sh deploy@your-server   # app + cron + one-off tools image
```
```bash
# on the server, in a folder holding docker-compose.yml and deploy/Caddyfile from the repository
cp .env.example .env.production      # fill in values: see OWNER-INPUTS.md section E
printf 'POSTGRES_PASSWORD=%s\nSITE_DOMAIN=www.example.com\n' "$(openssl rand -base64 32 | tr -d '/+=')" > .env
chmod 600 .env .env.production
docker compose up -d db
docker compose run --rm app node scripts/migrate.mjs
docker compose run --rm -e SEED_ADMIN_EMAIL=owner@yourdomain -e SEED_ADMIN_PASSWORD='<14+ chars>' tools npm run db:seed
docker compose up -d app caddy cron
docker image rm fow-tools:latest     # about 2 GB; ship it again only if needed
```
Then sign in at `/login`. The owner account is sent to `/mfa/setup` to enrol two-step verification (required by default).

Keep `SITE_MODE=preview` and `PAYMENTS_MODE=simulated` (or `stripe` with **test** keys) until launch approval.
In preview mode, robots.txt disallows everything and every page is `noindex`.

### Required `.env.production` values
`APP_URL`, `APP_SECRET` (32+ chars), `CRON_SECRET`, `SITE_MODE`, `PAYMENTS_MODE`; plus optional Stripe, SMTP, VAPID and verification codes.
`DATABASE_URL` and `STORAGE_DIR` are set by docker-compose.

## Stripe webhooks (test mode first)
Dashboard → Developers → Webhooks → endpoint `https://<domain>/api/stripe/webhook`, events:
`checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
`checkout.session.expired`, `charge.refunded`, `payment_intent.canceled`. Put the signing secret in `STRIPE_WEBHOOK_SECRET`.
For local testing: `stripe listen --forward-to localhost:3000/api/stripe/webhook`.

> **Cloud alternative (approved target):** Cloud Run + Neon + R2 + Resend, see **CLOUD-DEPLOYMENT.md**. This file
> describes the VPS / Docker Compose path, which stays fully supported as the fallback.

## Scheduled jobs (deploy/crontab, container time UTC)
| Job | Schedule | Purpose |
|-----|----------|---------|
| `expire` | every 15 min | releases expired holds, expires unpaid approvals |
| `reminders` | daily 16:00 UTC (8–9am Pacific) | upcoming pickup and return alerts, balance-due and overdue-balance reminders |
| `weekly-report` | Mondays 15:00 UTC | owner summary email |
| `cleanup` | daily 10:30 UTC | expired sessions, rate-limit rows, stale checkouts, analytics older than 25 months |
| backup | daily 10:15 UTC | `scripts/backup.sh` (pg_dump plus uploaded files, 14-day rotation) |

Jobs call `/api/cron/<job>` with `Authorization: Bearer $CRON_SECRET`. Any external scheduler can do the same.

## Backups and restore
- `scripts/backup.sh`: custom-format `pg_dump` (verified with `pg_restore --list`) plus a tar of `STORAGE_DIR` (only when files changed), 14-day rotation that never deletes the newest copy, optional off-site copy via rclone.
- **Off-site copy setup:** put an rclone config at `deploy/rclone/rclone.conf` on the server (gitignored, `chmod 600`) and set `BACKUP_RCLONE_REMOTE=<remote>:<bucket>/fow-backups` in `.env.production`. The cron image contains a pinned rclone binary. A failed copy is logged as `ERROR` and the job exits non-zero.
- `scripts/restore.sh <db.dump> [files.tar.gz]` restores into `DATABASE_URL`. It is destructive for the target and asks for confirmation.
- **Tested**: backup → restore into an empty database → row counts identical, files restored (see TESTING.md).
- Recommended: copy backups off the server (R2 or B2 free tier) and run a restore drill once a quarter.

## Updates and rollback
```bash
# your computer
scripts/ship-images.sh deploy@your-server
# server
docker compose exec cron sh /scripts/backup.sh       # backup before every update
docker compose run --rm app node scripts/migrate.mjs && docker compose up -d app cron
docker image prune -f
```
- **Rollback (code)**: every shipped image is also tagged with its Git commit: `FOW_APP_IMAGE=fow-app:<commit> docker compose up -d app`.
- **Rollback (data)**: migrations are forward-only and additive. If a migration must be undone, restore the pre-deploy backup (`scripts/backup.sh` before each deploy is recommended).
- Tag each release (`git tag v1.0.0`) so rollbacks have a target.

## Launch sequence (after owner approval only)
1. Complete OWNER-INPUTS sections A–D. In Admin, tick Pricing confirmed, Policies approved, RV Verified, and approve the agreement template.
2. Run a full test booking with Stripe **test** keys on the real domain: pay, refund, deposit hold and release, webhook delivery.
3. Set `SITE_MODE=live`, restart, check robots.txt, the sitemap and noindex removal, then submit the sitemap in Search Console and Bing.
4. **Separately**, when the owner approves live payments: live Stripe keys + `ALLOW_LIVE_PAYMENTS=yes`, restart, then a small real transaction and refund.

## Resource limits (1 GB server)
docker-compose.yml caps each container (`mem_limit`: db 160 MB, app 400 MB, caddy 64 MB, cron 128 MB), the Node heap (192 MB) and the logs (3 × 10 MB per container). If the server is upgraded, raise `APP_MEM_LIMIT`, `APP_HEAP_MB`, `DB_MEM_LIMIT` or `DB_POOL_MAX` in `.env`.

## Monitoring (free)
- The Docker healthcheck restarts the app on failure (`restart: unless-stopped`).
- Optional external uptime check (free tier of any uptime monitor) on `/robots.txt`.
- Admin → Audit shows sign-ins, MFA events, refunds and settings changes. Stripe's dashboard shows webhook failures.
