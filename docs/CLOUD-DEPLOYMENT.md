# Cloud deployment (Option A): Cloud Run + Neon + R2 + Resend, $0/month target

Status: **implemented and tested locally with stand-ins; NOT deployed.** Nothing here has been created in any
account, and no payment method, domain or subscription has been added. Live bookings and payments stay off
(`SITE_MODE=preview`, `PAYMENTS_MODE=simulated`, `ALLOW_LIVE_PAYMENTS=no`) until the owner approves activation.

Prices and free allowances below were checked by web search on 2026-12-04 and are marked *verify*: providers
change them, so confirm each one in the provider's console or pricing page before relying on it.

## 1. How the pieces fit

```
visitor ──https──> Cloudflare Worker (your domain, free plan)            Cloud Scheduler (2 jobs)
                    │ adds X-Proxy-Secret + X-Client-IP                    │ Bearer CRON_SECRET
                    │ caches photos + build files at the edge              │
                    ▼                                                      ▼
              Google Cloud Run  "fow"  (max 1 instance, scales to zero, request-based billing)
                    │ secrets: ONE Secret Manager secret mounted as /secrets/app.env
          ┌─────────┼──────────────┬───────────────────┐
          ▼         ▼              ▼                   ▼
   Neon Postgres  Cloudflare R2  Resend (SMTP)     Stripe (stays in test/simulated mode)
   (free plan)    private bucket (free plan)

GitHub (private repo): code, CI tests, and the nightly encrypted backup to Backblaze B2 (a third company).
```

Why a Worker instead of Google's options for the domain:

| Option | Cost | Why not / why |
|---|---|---|
| Google external HTTPS load balancer | about $18+/month (*verify*) | Breaks the $0 target |
| Cloud Run domain mapping | $0 | Google labels it *preview, not production-ready*, with limited regions and latency issues (*verify*) |
| Firebase Hosting rewrite to Cloud Run | $0 within the Spark limits | Works, but forwards only a cookie named `__session`. Supported: set `SESSION_COOKIE_NAME=__session` |
| **Cloudflare Worker (chosen)** | **$0** (100,000 requests/day, *verify*) | Production-grade, free certificate. Its hard daily cap also limits how much traffic can ever reach Cloud Run through the domain |

The domain itself (if approved) is registered at Cloudflare Registrar (.com ≈ $10.44/year, *verify*), so DNS,
certificate and Worker live in one free account.

## 2. What changed in the application (all VPS-compatible)

| Change | Files | Behaviour on a VPS (defaults) |
|---|---|---|
| S3/R2 storage driver | `src/lib/storage.ts`, media + files routes | `STORAGE_DRIVER=local` (unchanged) |
| Storage outage ≠ "not found" (503 + retry, not 404) | `src/app/media/...`, `src/app/api/files/...` | Same |
| Trusted client-IP resolution (fixes spoofable X-Forwarded-For behind Google's front end) | `src/lib/client-ip.ts`, `auth.ts`, `http.ts` | Single-proxy behaviour unchanged |
| Origin lock (only the Worker may reach the app) | `src/proxy.ts` | Off unless `PROXY_SHARED_SECRET` is set |
| Configurable session cookie name | `src/lib/auth.ts` | `fow_session` |
| DB pool survives server-closed idle connections (Neon suspends after 5 min; crashed the process before) | `src/lib/db.ts` | Also protects the VPS |
| Combined cron endpoints `hourly` / `daily` (2 scheduler jobs instead of 4) | `src/lib/jobs.ts`, `src/app/api/cron/[job]` | The individual jobs still exist |
| Secrets from one mounted file | `scripts/load-secrets.mjs`, `scripts/start.mjs`, Dockerfile | No-op without `SECRETS_FILE` |
| Upload limit through the request proxy raised to 12 MB | `next.config.ts` | Same |
| Friendly "try again" page when a page cannot render (e.g. database paused) | `src/app/error.tsx` | Same |
| Worker front with edge cache | `deploy/cloudflare/worker.mjs` | Not used |
| Cloud Run scripts | `deploy/cloudrun/deploy.sh`, `ar-cleanup-policy.json` | Not used |
| Independent encrypted backups + restore check | `scripts/cloud-backup.sh`, `scripts/cloud-restore.sh`, `.github/workflows/backup.yml` | VPS keeps `scripts/backup.sh` |
| CI | `.github/workflows/ci.yml` | n/a |

## 3. Spending protection

### What is capped or bounded

| Service | Protection in place | Effect |
|---|---|---|
| Cloud Run | `--max-instances 1`, `--min-instances 0`, request-based billing (`--cpu-throttling`), 512 MiB, no CPU boost, 60 s timeout | At most one 1-vCPU instance ever exists. It costs nothing while idle, and CPU is billed only while a request is running |
| Cloud Run | Origin lock: requests not coming through the Worker get 403 in about 1 ms, before any database or storage work | Traffic through the domain is limited by the Worker's free 100,000 requests/day |
| Cloud Run | Edge cache in the Worker for `/media/*` and `/_next/static/*` | Repeat photo and script downloads never reach Google, which protects the small free egress allowance (about 1 GiB/month from North America, *verify*) |
| Cloud Run | `deploy.sh lockdown` kill switch | Removes public access in seconds; Google rejects requests before the container. Note: the next `deploy.sh deploy` re-opens access |
| Google billing | `deploy.sh budget`: $1 budget, e-mail alerts at $0.50, $1, $5 actual and $1 forecast | **Alerts only; a budget does not stop spending** |
| Google billing | Spend cap: if the Billing console offers a project spend cap, set it to $1 (*verify availability*) | Pauses services when reached. Persistent storage (images, secrets) can still accrue small charges |
| Artifact Registry | Cleanup policy keeps the 2 newest images | Stays under the 0.5 GB free storage (*verify*) |
| Secret Manager | One secret, older versions disabled automatically | Within the 6 free active versions (*verify*) |
| Cloud Scheduler | 2 jobs | Within the 3 free jobs per billing account (*verify*) |
| Neon, Resend, Cloudflare Workers | Free plans, **no payment method added** | They cannot charge. At the limit they stop: the database suspends, email is refused, the Worker returns errors |
| GitHub Actions | Free plan with no payment method (or spending limit $0) | Hard stop at 2,000 minutes/month. Backups use about 90 and CI a few per push |

### What cannot be capped (honest list)

| Item | Why | Worst case and mitigation |
|---|---|---|
| Cloud Run compute when someone floods the `*.run.app` address directly (not through the Worker) | The 403 is cheap but still keeps the single instance busy. Google offers no hard per-service dollar cap | Bounded by `max-instances 1`: a 24/7 flood would be about **$60/month** (2.6M vCPU-s minus 180k free × $0.000024, plus memory, *verify*). The address is random and never published. Budget alerts arrive within hours, then `deploy.sh lockdown` |
| Cloud Run usage from heavy real traffic | Free tier ≈ 180,000 vCPU-seconds/month, roughly 50 busy hours | A site near the Worker's 100k requests/day cap would cost about $3–5/month. That would be a success problem; see upgrade path (HOSTING-OPTIONS.md Option C) |
| Cloudflare R2 beyond 10 GB or 1M/10M operations | R2 needs a payment method on file and has no hard cap (*verify*) | Upload size limits, rate limits, private bucket and no public listing. 10 GB holds tens of thousands of photos and documents. Beyond it, $0.015/GB-month |
| Google egress beyond the free allowance | Usage-priced | Mostly removed by the edge cache. Pages are small HTML |
| Domain renewal | Annual registrar fee | ≈ $10.44/year (*verify*), only if the owner approves the domain |

## 4. Deployment runbook (owner-approved steps only; nothing below has been run)

Prerequisites on the deploying computer: Docker with buildx, `gcloud`, `wrangler` (Cloudflare CLI), git.

1. **Accounts (owner):** Google Cloud project with billing account (card required), Neon, Cloudflare,
   Resend, Backblaze B2, private GitHub repository. Enable 2-step verification on every one.
2. **Neon:** create the project in a US West region. Create two roles: `app` (read/write) and `backup` (read-only).
   Use the pooled or direct connection string with `sslmode=verify-full`.
3. **R2:** create the private bucket `fow-files`. Create an API token for this bucket only, with Object Read & Write
   for the app and a separate read-only token for backups. Never enable public access or an r2.dev URL.
4. **Resend:** verify the sending domain (SPF/DKIM DNS records at Cloudflare), then create an API key with
   sending permission only. SMTP settings: `SMTP_HOST=smtp.resend.com`, `SMTP_PORT=465`, `SMTP_USER=resend`,
   `SMTP_PASS=<API key>`. The free plan allows 3,000/month and 100/day (*verify*).
5. **Secrets file:** copy `.env.example` to `cloud.env` (git-ignored) and fill it in.
   - `DATABASE_URL` (Neon), `APP_SECRET` (`openssl rand -hex 32`), `APP_URL=https://<domain>`
   - `SITE_MODE=preview`, `PAYMENTS_MODE=simulated`, `ALLOW_LIVE_PAYMENTS=no`
   - `CRON_SECRET`, `PROXY_SHARED_SECRET` (each `openssl rand -hex 32`)
   - `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
   - `SMTP_*`, `EMAIL_FROM` (in quotes), `OWNER_ALERT_EMAIL`, VAPID keys, `REQUIRE_ADMIN_MFA=yes`
   - Then `chmod 600 cloud.env`.
6. `export GCP_PROJECT=<id>`, then run in order:
   - `deploy/cloudrun/deploy.sh setup`
   - `deploy/cloudrun/deploy.sh secrets cloud.env`
   - `deploy/cloudrun/deploy.sh deploy`
   - `deploy/cloudrun/deploy.sh migrate cloud.env`
   - `BILLING_ACCOUNT=<id> deploy/cloudrun/deploy.sh budget`
   - `CRON_SECRET=<same> deploy/cloudrun/deploy.sh schedule`
7. **Move existing files** (only if moving from a VPS): `rclone copy storage r2:fow-files`. The object keys
   are the same, so nothing in the database changes.
8. **Domain via the Worker:**
   - `cp deploy/cloudflare/wrangler.toml.example deploy/cloudflare/wrangler.toml` (git-ignored).
   - Set `ORIGIN` to the run.app URL from `deploy.sh status` and the route to your domain.
   - `wrangler secret put PROXY_SHARED_SECRET` (same value as in `cloud.env`), then `wrangler deploy`.
9. **Verify the domain** (this cannot be tested before real accounts exist):
   - `https://<domain>/` loads with a valid certificate.
   - `curl -I https://<run.app URL>/` returns **403** (origin lock).
   - Sign in and out works (cookie through the Worker).
   - An upload of an 11 MB photo succeeds.
   - A second load of a photo shows `cf-cache-status: HIT`.
   - The "Login activity" in admin shows your real IP, not Google's or Cloudflare's.
10. **Backups:** add the GitHub secrets and variables listed at the top of `.github/workflows/backup.yml`. Run it once
    by hand (Actions → backup → Run workflow) and check that both steps are green.

## 5. Backup and recovery (independent of Google, Neon and Cloudflare)

| Layer | What | Where | Retention |
|---|---|---|---|
| 1 | Neon point-in-time restore | Neon | 6 hours on the free plan (*verify*) |
| 2 | **Nightly encrypted `pg_dump`** (AES-256 with your passphrase), restore-tested on every run | Backblaze B2, a different company | 14 days, newest always kept |
| 3 | **Encrypted files archive** (R2 bucket), made only when files changed | Backblaze B2 | 14 days, newest always kept |
| 4 | The code | GitHub private repo, plus the git bundle in `deliverables/` | Permanent |

The passphrase is the one thing that must be kept **offline** (password manager plus a paper copy). Without it the
backups cannot be read; that is the point.

**Restore drill** (tested here: 37/37 tables, 2,124/2,124 rows identical; 4/4 files identical; wrong passphrase refused):

```
# Database: create an EMPTY Neon branch or database first, never restore over the live one blindly
CONFIRM=yes DATABASE_URL='<new empty db>' BACKUP_REMOTE=b2:fow-backups/fow BACKUP_PASSPHRASE='...' \
  scripts/cloud-restore.sh latest-db
# Files:
scripts/cloud-restore.sh files b2:fow-backups/fow/files/files-<stamp>.tar.gz.gpg r2:fow-files
```

Then point `DATABASE_URL` in `cloud.env` at the restored database and run `deploy.sh secrets cloud.env` and then `deploy.sh deploy`.
The same backups also restore onto a VPS (plain `pg_restore`, files into `./storage`).

## 6. Moving to a VPS later (no rewrite)

The VPS path is the original, measured `docker-compose.yml` stack (docs/DEPLOYMENT.md, HOSTING.md):

1. Restore the newest backup (section 5) into the VPS Postgres, and `rclone copy r2:fow-files ./storage`.
2. Use the same `.env` minus the cloud-only lines: drop `STORAGE_DRIVER=s3`/`S3_*` (local disk is the default),
   `PROXY_SHARED_SECRET`, `CLIENT_IP_HEADER` and `SECRETS_FILE`.
3. Point DNS at the VPS (or keep the Worker with `ORIGIN` set to the VPS address and keep the origin lock on).

Nothing in the code is Cloud Run-specific: the same image, migrations, cron endpoints and tests run in both places.
The harness in section 7 ran the same image that docker-compose uses.

## 7. What was tested (scale-to-zero harness)

The harness emulates the production chain locally: the real `worker.mjs` (in Node) in front of the production
image, with 1 CPU / 512 MiB, a read-only root filesystem, the secret file mounted read-only, an S3 server standing in for R2,
PostgreSQL standing in for Neon, and an SMTP server standing in for Resend.
**Before every check the container was destroyed and every database connection killed** (scale to zero plus
Neon suspend), then a fresh container served the check. Results are in TESTING.md, "Cloud (Option A) verification".

Not testable without real accounts (listed under pre-launch actions): the real domain, certificate and Worker on
Cloudflare; Google's front end; Neon's own resume latency; Resend delivery and inbox placement; R2's real API; Cloud
Scheduler delivery; GitHub Actions on GitHub's runners; and billing alerts.
