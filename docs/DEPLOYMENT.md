# Deployment, operations and rollback

> Nothing has been deployed. These are instructions for when the owner decides to proceed.

## Recommended hosting (target: under $20/month total)
**One small Linux VPS running Docker Compose**: app, PostgreSQL 16, Caddy (automatic HTTPS) and a cron/backup container.
1 vCPU and 1–2 GB RAM is enough for this traffic level. See COSTS.md for price ranges, which must be re-checked before purchase.

Why not serverless free tiers: Vercel Hobby is non-commercial only, and serverless needs a separately hosted Postgres plus a cron service. One VPS keeps cost flat and data in one place.

## First deployment
```bash
# on the server (Ubuntu 24.04 LTS or similar) with Docker installed
git clone <private repo> fow && cd fow
cp .env.example .env.production      # fill in values: see OWNER-INPUTS.md section E
cat > .env <<EOF                     # read by docker compose itself
POSTGRES_PASSWORD=$(openssl rand -base64 32 | tr -d '/+=')
SITE_DOMAIN=www.example.com
EOF
chmod 600 .env .env.production
docker compose up -d --build db app caddy cron
docker compose run --rm tools npm run db:migrate
docker compose run --rm -e SEED_ADMIN_EMAIL=owner@yourdomain -e SEED_ADMIN_PASSWORD='<14+ chars>' tools npm run db:seed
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
- `scripts/backup.sh`: custom-format `pg_dump` (verified with `pg_restore --list`) plus a tar of `STORAGE_DIR`, 14-day rotation, optional off-site copy via rclone (`BACKUP_RCLONE_REMOTE`).
- `scripts/restore.sh <db.dump> [files.tar.gz]` restores into `DATABASE_URL`. It is destructive for the target and asks for confirmation.
- **Tested**: backup → restore into an empty database → row counts identical, files restored (see TESTING.md).
- Recommended: copy backups off the server (R2 or B2 free tier) and run a restore drill once a quarter.

## Updates and rollback
```bash
git pull && docker compose build app && docker compose run --rm tools npm run db:migrate && docker compose up -d app
```
- **Rollback (code)**: `git checkout <previous tag> && docker compose up -d --build app`.
- **Rollback (data)**: migrations are forward-only and additive. If a migration must be undone, restore the pre-deploy backup (`scripts/backup.sh` before each deploy is recommended).
- Tag each release (`git tag v1.0.0`) so rollbacks have a target.

## Launch sequence (after owner approval only)
1. Complete OWNER-INPUTS sections A–D. In Admin, tick Pricing confirmed, Policies approved, RV Verified, and approve the agreement template.
2. Run a full test booking with Stripe **test** keys on the real domain: pay, refund, deposit hold and release, webhook delivery.
3. Set `SITE_MODE=live`, restart, check robots.txt, the sitemap and noindex removal, then submit the sitemap in Search Console and Bing.
4. **Separately**, when the owner approves live payments: live Stripe keys + `ALLOW_LIVE_PAYMENTS=yes`, restart, then a small real transaction and refund.

## Monitoring (free)
- The Docker healthcheck restarts the app on failure (`restart: unless-stopped`).
- Optional external uptime check (free tier of any uptime monitor) on `/robots.txt`.
- Admin → Audit shows sign-ins, MFA events, refunds and settings changes. Stripe's dashboard shows webhook failures.
