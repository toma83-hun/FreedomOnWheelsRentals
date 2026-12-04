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

## Simulated, not yet verified with the real service
| Area | Status |
|------|--------|
| Stripe Checkout | Code complete (sessions, idempotency, webhooks incl. signature check, refunds, manual-capture deposit holds). Exercised **only via the simulated checkout and synthetic webhook events**. **Needs a run with Stripe test keys**, including deposit hold, capture and release, and real webhook delivery. |
| Email | Without SMTP, messages are recorded in the outbox as "skipped". **Real delivery is untested.** |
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
