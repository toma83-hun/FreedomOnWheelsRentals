# Testing: what was verified, and how

Three kinds of evidence are kept clearly separate:
- **Automated**: repeatable test suites that pass in this repository.
- **Simulated**: real code paths with a stand-in for an external service (simulated checkout instead of Stripe, emulated phones instead of real devices).
- **Real-device**: on physical phones or real third-party services. **None has been done yet.**

## Automated, all passing at handoff
Commands: `npm test` (Vitest) · `npm run test:e2e` (Playwright, needs a running app and a seeded **dev** database).

| Suite | Count | Covers |
|-------|------:|--------|
| Unit: `tests/unit/pricing.test.ts` | 14 | weekday/weekend split, no fake "weekend" label, reservation payment and balance, pay-in-full window, minimum nights, lead time, unpriced vehicle, season/event rules, fees/extras/tax, discount stacking rules, no negative totals, promo validation, rule priority, cancellation tiers |
| Unit: `tests/unit/security.test.ts` | 13 | TOTP against RFC 6238 vectors and window, Markdown XSS escaping and link sanitising, no h1 from content, template-variable escaping, analytics source classification (search, AI assistant, social), visitor-hash rotation, bot and device detection, AES-GCM tamper detection, constant-time compare |
| Integration (real PostgreSQL, `fow_test`) | 14 (run with a deliberately small 4-connection pool) | DB exclusion constraint; **8 simultaneous requests → exactly 1 succeeds**; overlap vs. same-day turnover; expired holds release; decline/cancel frees dates; customer can't cancel others' bookings; checkout reuse (no duplicate payments); checkout refused for another customer; settlement idempotent + amount verification + booking confirmation + no duplicate owner alerts; **Stripe webhook event processed once**, tampered amount rolled back; one-pending-payment unique index; live-payment interlock; **launch interlock**; session cookie is `Secure` in production and only the preview may relax it (never in live mode) |
| Integration: `tests/integration/storage.test.ts` | 11 (6 run only with an S3 endpoint: `S3_TEST_ENDPOINT`) | Same contract for local disk and S3/R2: put/get/delete, not-found vs outage, path traversal rejected, wrong credentials fail loudly |
| Integration: `tests/integration/db-resilience.test.ts` | 1 | Database closes idle connections (Neon suspend): the next query succeeds and the process does not crash (bug 17) |
| Integration: `tests/integration/jobs.test.ts` | 2 | Combined `hourly` / `daily` jobs; weekly report only on Mondays (Pacific), including late Monday evening |
| Unit: `tests/unit/edge.test.ts` | 12 | Client-IP resolution (spoofed X-Forwarded-For ignored), the real Cloudflare Worker: header overwrite, cookies, 2 MB upload, redirects, edge cache stores only public immutable assets, refuses to run unconfigured |
| Unit: `tests/unit/secrets.test.ts` | 3 | One-file secrets loader: parsing, never overrides explicit settings, fails loudly when missing |
| E2E (Chromium; desktop + emulated Pixel 7) | 16 defined, 14 run (2 desktop-only skips) | **booking funnel analytics: a price quote sends exactly one `quote_started` event**; anonymous/customer access control; preview noindex; **full flow: request → availability hold → other customer gets 404 → owner approves → simulated payment → booking confirmed → fake image rejected → real upload → drawn e-signature → PDF → private file access control (401 / no-store) → partial refund**; public pages without console errors; **offline: cached public page opens, availability is NOT shown from cache, private routes never cached**; **owner MFA: enrol, password-only blocked, wrong code rejected, valid code accepted, replayed code rejected** |

The integration tests refuse to run unless the database name ends in `_test`.

A guard in `src/lib/db.ts` makes any test fail if code queries the shared connection pool while holding a transaction (the cause of bug 10 below). In production the guard only logs a warning.

## Other checks performed (manual or one-off, automated tools)
- `next build` succeeds **with no env file and no database** (verified by removing `.env.local`).
- **Docker**: production image built and run. The full E2E suite passed against the container (argon2, sharp, pdf-lib, private storage as a non-root user).
- **Backup/restore**: `scripts/backup.sh` → `scripts/restore.sh` into an empty database; row counts identical, files restored.
- **Lighthouse** (mobile emulation, local server): Performance 92–95, Accessibility 100 (after fixing 4 issues it found), Best Practices 100, SEO 100 in live mode.
- Live-mode robots.txt, sitemap and structured data inspected. Confirmed no `Offer` price while pricing is unconfirmed.
- Screenshots: desktop 1440 px and iPhone 13 / iPhone SE emulation (`docs/screenshots/`). These led to the mobile header fix.
- Lint (`eslint`) and type-check (`tsc`) clean.
- **Small-server load test** (hosting revision): the production stack ran inside a hard 1 vCPU / 700 MiB memory limit, with realistic traffic, booking races, signed webhooks, photo uploads, stress and a 10-minute soak. Results and method are in HOSTING.md: peak 264 MiB, 0 errors, no restarts. The off-site backup copy was restored into an empty database with identical row counts.

## Cloud (Option A) verification: scale-to-zero harness (2026-12-04)
Production image, 1 CPU / 512 MiB, read-only root filesystem, secrets file mounted read-only, behind the **real
`deploy/cloudflare/worker.mjs`** (run in Node), with an S3 server for R2, PostgreSQL for Neon and an SMTP server for
Resend. **Before every check the container was destroyed and all database connections were killed** (scale to zero
plus Neon suspend), then a fresh container served the check. The full run was repeated three times; the last run used the final code. (In the first run the file check failed because the harness itself left the S3 stand-in with a stale cache; the setup was fixed. The app correctly answered 503, not a false 404.)
Re-run it yourself: `tests/cloud/README.md`.

| Check (each after a cold start) | Result |
|---|---|
| Cold start to first page through the front (21 starts over 3 runs) | **0.91–1.16 s** |
| Origin lock | Direct to the app: 403 (also with spoofed headers or a wrong secret); with the secret: 200; through the front (visitor-supplied secret ignored): 200; webhook sent straight to the run.app address: 403 |
| Booking E2E: request, approval, simulated payment, licence upload, e-signature, PDF, refund | **6/6 passed** |
| Full E2E suite (desktop + mobile) | **14 passed, 2 skipped** (the same desktop-only skips as always) |
| Signed Stripe webhook | First 200 → booking confirmed, payment succeeded exactly once, 1 event recorded; duplicate 200 with no double processing; forged signature 400 |
| Cloud Scheduler calls (`/api/cron/hourly`, `/api/cron/daily`) | 200 with the secret (93 ms / 22 ms); 401 without or with a wrong secret |
| Files after restarts | 6/6 private documents served, including ones uploaded by earlier containers; signed-agreement PDF generated in 420–650 ms in a fresh container; unknown file 404 |
| Email through SMTP with authentication (Resend stand-in) | 10/10 notifications of the booking lifecycle delivered; outbox shows 10 sent, 0 failed |
| Memory | 102–109 MiB of 512 MiB after the full suite |
| Container log after all checks | 0 errors, 0 warnings |
| R2 unavailable | Photos 503 with retry (not a cached 404); pages keep working; recovers by itself |
| Database unavailable | Visitors see a friendly "try again in a few minutes" page (status 500, checked in a browser); process stays up; recovers by itself |
| Same image in VPS mode (local disk, plain env vars, no proxy) | Booking E2E 6/6, cron 200; `docker-compose.yml` unchanged and valid |
| Backups | Encrypted (no plaintext signature or e-mail addresses in the file); restore into an empty database: 37/37 tables, 2,124/2,124 rows identical, double-booking constraint present; files 4/4 identical; wrong passphrase refused; unchanged files skipped; changed files archived; rotation deletes only old backups and never the newest |
| CI workflow steps on a fresh database | Migrations apply; 63 passed + 6 S3 tests skipped (no S3 server in CI) |

Not testable without the real accounts (pre-launch actions in CLOUD-DEPLOYMENT.md): Cloudflare's real edge and
certificate, Google's front end, Neon's own resume time, Resend delivery and inbox placement, R2's real API, Cloud Scheduler,
GitHub's runners and billing alerts.

## Simulated, not yet verified with the real service
| Area | Status |
|------|--------|
| Stripe Checkout | Code complete (sessions, idempotency, webhooks incl. signature check, refunds, manual-capture deposit holds). Exercised **only via the simulated checkout and synthetic webhook events**. **Needs a run with Stripe test keys**, including deposit hold, capture and release, and real webhook delivery. |
| Email | Without SMTP, messages are recorded in the outbox as "skipped". Delivery through an authenticated SMTP server was tested with a local stand-in (10/10). **Delivery through Resend itself and inbox placement are untested.** |
| Push notifications | Subscription and sending code present; **no VAPID keys were configured**, so no push has actually been delivered. |
| Phones / PWA install | Only **emulated** (Playwright device profiles). Install prompts, iOS "Add to Home Screen", push on iOS/Android, camera upload and signature drawing with a finger are **not verified on real devices**. |

## Bugs found by testing and fixed
1. **Owner MFA bypass** when MFA enrolment was optional (`REQUIRE_ADMIN_MFA=no`): an enrolled owner could reach the dashboard with a password only. Now enforced whenever enrolled.
2. TOTP codes could be **replayed** within their validity window. Now single-use.
3. Service worker **reloaded the page on first visit** (interrupted navigation).
4. Public pages had stopped being cached for offline use after switching to per-request rendering.
5. Build required a database (eager pool) and baked `SITE_MODE` into robots.txt at build time.
6. Cron container would have run jobs **without `CRON_SECRET`** (busybox crond drops env vars).
7. Mobile header overlap on narrow phones; 4 accessibility issues (contrast, ARIA role, heading order).
8. Unconfirmed draft price published in structured data; quote showed a meaningless "Weekend nights" line; times displayed in server UTC instead of Pacific.
9. *(Found during the Assignment #002 organic-marketing review)* The booking funnel's **"price quote" step was never recorded**: the server accepted the event, but the booking widget never sent it, so the owner's funnel showed 0 quotes and the "abandoned quotes" figure was meaningless. The widget now sends one `quote_started` event per quoted date range and a `request_started` event when "Request to book" is clicked. The dashboard shows a "Got a price quote" step, and a new E2E test covers it.
10. *(Hosting revision)* **Connection-pool deadlock under concurrent booking requests.** The booking-request transaction read settings through the shared pool while holding its own connection. With a small pool, simultaneous requests waited on each other forever, so customers' pages hung. Fixed: the settings read uses the transaction's connection, pool waits time out after 10 s, and the guard above catches the pattern in tests (with the fix removed, 11 integration tests fail).
11. *(Hosting revision)* **The image resizer could crash the server.** 24 first-time image resizes at once used about 650 MB, and the app was killed for running out of memory (22 failed requests). Anyone could have triggered this on purpose. Fixed: sizes are generated once at upload, and the on-demand resizer is disabled.
12. *(Hosting revision)* **Off-site backups never ran in the production container.** The backup container had no `rclone`, and a failed copy was not reported as a failure. Fixed: a pinned rclone binary is in the cron image, failures log `ERROR` and exit non-zero, and the off-site copy was tested end to end, including a restore.
13. *(Hosting revision)* **The cron container downloaded a package every time it started.** If the internet was briefly unavailable during a restart, hold expiry, reminders and backups stopped. Fixed: it uses the built-in `wget`, with no download.
14. *(Hosting revision)* **Uploading several large photos at once failed silently.** Uploads over the 12 MB form limit were dropped with no message. Fixed: the page now shows a clear size message before uploading (11 MB per upload).
15. *(Hosting revision)* **Deleting a vehicle photo that was also a blog-post cover deleted the image file**, breaking the post. Fixed: files are deleted only when no post or vehicle still uses them.
16. *(Hosting revision)* **The production image contained old backup archives, docs and tests** (no secrets). Fixed in `.dockerignore`: the app files are now 78 MB.

17. *(Option A)* **The app crashed when the database closed idle connections.** The connection pool had no error handler, so a server-side disconnect (what Neon does when it suspends after 5 idle minutes, or any database restart) was an unhandled error that stopped the Node process. Proven by a test (3 unhandled errors), fixed in `src/lib/db.ts`. The fix protects the VPS setup too.
18. *(Option A)* **Rate limits and the login-activity log could be fooled behind Google's front end.** The app used the first X-Forwarded-For entry, which the visitor controls. Fixed in `src/lib/client-ip.ts`: it uses the address added by the trusted proxy.
19. *(Option A)* **A storage outage looked like a missing file.** Every storage error returned 404, which browsers and caches remember. Now a missing file is 404, and an outage is 503 with "retry later".
20. *(Option A, found by the scale-to-zero harness)* **The migration command could not read a private secrets file.** The container runs as a non-root user, so a `chmod 600` secrets file was unreadable and failed with a raw permission error. Fixed in `deploy.sh migrate` (runs with your user id), and the loader now explains the problem.
