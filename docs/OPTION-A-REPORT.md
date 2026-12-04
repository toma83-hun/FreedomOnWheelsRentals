# Option A: consolidated development report (2026-12-04)

**Summary.** The application is adapted for Google Cloud Run + Neon PostgreSQL + Cloudflare R2 + Resend, with a
free Cloudflare Worker serving the custom domain and nightly encrypted backups to a third company. Everything was
tested locally against stand-ins for those services, including after simulated scale-to-zero. **Nothing has been
deployed, purchased, or activated.** Live bookings and payments remain disabled.

Runbook: CLOUD-DEPLOYMENT.md · Test evidence: TESTING.md · Decisions: DECISIONS.md #18–21.

## 1. Your nine requirements

| # | Requirement | Status |
|---|---|---|
| 1 | Preserve all functionality, security controls, booking safeguards and tests | **Done.** All 70 automated tests pass (41 existing + 29 new); the full E2E suite (14 passed, 2 skips as before) passes against the cloud configuration. The double-booking constraint, payment interlocks, MFA, rate limits and audit log are unchanged. |
| 2 | Keep live bookings and payments disabled | **Done.** `SITE_MODE=preview`, `PAYMENTS_MODE=simulated` and `ALLOW_LIVE_PAYMENTS=no` are in the runbook; both interlocks unchanged. |
| 3 | Domain without a paid load balancer | **Solved by design, final check needs your accounts.** A free Cloudflare Worker in front of Cloud Run (the load balancer costs about $18+/month; Google labels Cloud Run domain mapping preview, not production-ready). The real Worker code was tested in front of the app (cookies, uploads, redirects, origin lock). The live domain and certificate can only be checked once the account and domain exist (runbook step 9). Firebase Hosting is the supported alternative. |
| 4 | Genuine spending protections; name what cannot be capped | **Done**, CLOUD-DEPLOYMENT.md §3. Caps: max 1 instance, scale to zero, CPU billed only during requests, origin lock, edge cache, $1 budget alerts, an emergency `lockdown` switch, image cleanup, free plans without cards (Neon, Resend, Workers, GitHub). **Cannot be hard-capped:** a flood sent straight to the hidden run.app address (worst case about $60/month, bounded by the single instance), R2 above 10 GB, egress above the free allowance, and domain renewal. |
| 5 | Test reservations, webhooks, PDFs, file storage and scheduled jobs after scale-to-zero | **Done.** Before every check the container was destroyed and all database connections killed. All checks passed (TESTING.md, "Cloud (Option A) verification"). |
| 6 | Independent backup and recovery | **Done.** Nightly AES-256-encrypted database dump and files archive to Backblaze B2 (a different company from Google, Neon and Cloudflare), automatically restore-tested on every run. Restore was verified here: every table and row identical. |
| 7 | Movable to an inexpensive VPS without a major rewrite | **Confirmed by test.** The same image ran in VPS mode (local disk, no proxy settings) and passed the booking E2E; `docker-compose.yml` is unchanged. A move is a restore plus a configuration change (CLOUD-DEPLOYMENT.md §6). |
| 8 | No purchase, deployment or activation | **Complied.** No accounts, cards, domains or services were created. The deploy scripts exist but have never been run. |
| 9 | Do not interfere with the trading project | **Complied.** Only this repository and scratch files were touched. |

## 2. What changed

**Application code** (all off by default, so the VPS setup behaves as before):
- `src/lib/storage.ts`: S3/R2 driver (signed requests, timeouts, retries); outages now return 503 instead of a false 404.
- `src/lib/client-ip.ts` (new), `auth.ts`, `http.ts`, analytics: the real visitor IP behind proxies (fixes spoofable rate-limit keys).
- `src/proxy.ts` (new): origin lock, so only the Worker can reach the app.
- `src/lib/db.ts`: the pool survives closed idle connections (previously **crashed the process**; Neon does this every time it suspends).
- `src/lib/jobs.ts`, `src/app/api/cron/[job]`: combined `hourly` / `daily` jobs for 2 free scheduler jobs.
- `src/app/error.tsx` (new): a friendly "try again in a few minutes" page instead of a raw error during outages.
- `next.config.ts`: 12 MB upload limit through the proxy layer.
- `scripts/load-secrets.mjs`, `scripts/start.mjs`, Dockerfile: all secrets come from one mounted file (stays within the free Secret Manager allowance).

**Deployment and operations (new):**
- `deploy/cloudrun/deploy.sh`: setup, secrets, deploy, migrate, schedule, status, budget, lockdown/unlock.
- `deploy/cloudrun/ar-cleanup-policy.json`.
- `deploy/cloudflare/worker.mjs`: domain front, origin secret, real client IP, redirect rewrite, edge cache. Also `wrangler.toml.example`.
- `scripts/cloud-backup.sh` and `scripts/cloud-restore.sh`.
- `.github/workflows/backup.yml` (nightly, with restore check) and `.github/workflows/ci.yml`.
- `tests/cloud/`: the scale-to-zero harness, so anyone can re-run it.

**Tests (new, 29):** storage contract for local disk and S3 (11), database resilience (1), combined jobs (2), Worker and client IP (12),
secrets loader (3). 70 in total with the 41 existing tests; 6 of the storage tests need an S3 endpoint and are skipped without one.

**Docs:** CLOUD-DEPLOYMENT.md (new), this report (new), TESTING, SECURITY, STATUS, DECISIONS, COSTS, HOSTING-OPTIONS,
ARCHITECTURE, DEPLOYMENT, OWNER-CHECKLIST, `.env.example`, `.gitignore`.

## 3. What was tested

| Area | How | Result |
|---|---|---|
| Unit + integration | Vitest against real PostgreSQL and an S3 server | 70/70 |
| Type check, lint | `tsc`, `eslint` | 0 errors. 10 warnings, all pre-existing in unchanged files |
| Cloud chain after scale-to-zero | Production image, 1 CPU / 512 MiB, read-only filesystem, behind the real Worker code; container destroyed and DB connections killed before every check | Cold start about 1 s; origin lock; booking E2E 6/6; full E2E 14 passed / 2 skipped; Stripe webhook once-only; cron 200 / 401; files and signed PDF after restarts; 10/10 emails via authenticated SMTP; about 108 MiB memory; clean logs |
| Outages | R2 stopped, database stopped | Friendly behaviour, no crash, automatic recovery |
| VPS compatibility | Same image, VPS settings | Booking E2E 6/6, cron OK, compose file valid and unchanged |
| Backups | Real scripts against stand-ins | Encrypted; full restore identical (37 tables, 2,124 rows, constraint present); files identical; wrong passphrase refused; skip-unchanged, rotation verified |
| CI | Workflow steps on a fresh database | Migrations and tests pass |
| Bugs found and fixed | | 4 (TESTING.md bugs 17–20); the most serious was the database-disconnect crash |

## 4. Remaining issues and risks (honest list)

1. **Not verified on the real services** (needs your accounts): Cloudflare edge, certificate and cache; Google's front end;
   Neon's resume time; Resend delivery and spam placement; the R2 API; Cloud Scheduler; GitHub-hosted runners; billing alerts.
   Stand-ins speak the same protocols, but they are not the services themselves.
2. **First visitor after a quiet period waits about 1–3 s:** about 1 s container start (measured) plus Neon's resume
   time (not measurable here). Later requests are fast.
3. **Neon's free compute (100 CU-hours/month, *verify*) is the tightest limit.** At the smallest size, that is about
   400 hours of database activity per month. The hourly job uses at most about 15% of it. Heavy, all-day traffic could use
   it up; the database then **pauses until next month** (no charge; visitors see the "try again" page). Watch the
   Neon usage page monthly. The fix is the usage-based plan (a few dollars) or moving to the VPS.
4. **Costs that cannot be hard-capped** are listed in requirement 4 above. The realistic expected bill is $0. The
   theoretical worst case requires a sustained attack on an address that is never published.
5. **A card on file** is required at Google (and very likely at Cloudflare for R2) even at $0 usage.
6. **GitHub may disable scheduled workflows** in repositories with no activity for 60 days (documented for public
   repositories; *verify* for private). GitHub e-mails on failure; check the backup workflow monthly.
7. **The emergency lockdown also stops scheduled jobs**, and the next deploy re-opens public access (documented).
8. Firebase Hosting (the alternative domain route) was not tested beyond the configurable cookie name.
9. Free-tier figures were checked by web search, not on provider consoles (marked *verify* throughout).
10. Unchanged from before: Stripe test-mode run, real phone tests and legal review are still outstanding (STATUS.md).

## 5. Actions required before launch

Owner (only you can do these):
1. Create the free accounts in OWNER-CHECKLIST §8a: Google Cloud with billing, Neon, Cloudflare, Resend, Backblaze B2,
   and a private GitHub repository. Turn on two-step sign-in everywhere.
2. Approve the **domain purchase** (≈ $10.44/year, *verify*) and choose the name.
3. Choose and safely store the **backup passphrase** (password manager plus paper).
4. Give the go-ahead to **deploy** (runbook §4). Deployment stays in preview mode.

Then, with you (each step in the runbook):
5. Set the $1 budget alerts (`deploy.sh budget`) and, if Google offers it, a spend cap.
6. Run the domain checks (runbook step 9) and one manual backup run with its restore check.
7. Run Stripe in **test mode** end to end, including webhooks to the real domain.
8. Test real email (Resend, domain verified) and push, and test on a real iPhone and Android phone.
9. Complete OWNER-INPUTS.md (facts, photos, pricing, policies, legal review).
10. Separate explicit approvals: **live bookings** (`SITE_MODE=live`), and later **live payments**.
