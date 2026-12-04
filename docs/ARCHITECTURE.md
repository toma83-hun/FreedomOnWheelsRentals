# Architecture

This document explains how the system is put together. For why each choice was made, see DECISIONS.md.

## 1. Overview
One deployable web application, plus PostgreSQL and two small helper containers.

```
                ┌─────────────────────────── one server (Docker Compose) ───────────────────────────┐
 Browser / PWA  │                                                                                     │
 ──HTTPS────────┼─▶ Caddy ──▶ Next.js app (Node 22, non-root) ──▶ PostgreSQL 16 (internal network)   │
                │     (TLS, headers)   │                                 ▲                           │
                │                      ├──▶ /storage (private files)     │                           │
                │                      └──▶ outbound: Stripe API, SMTP, Web Push                     │
                │  cron container ── authenticated HTTP ──▶ /api/cron/* (expiry, reminders, reports)  │
                │                 └─ nightly backup.sh: pg_dump + files ──▶ optional off-site copy    │
                └─────────────────────────────────────────────────────────────────────────────────────┘
 Stripe ──webhook (signed)──▶ /api/stripe/webhook
```

| Layer | Technology |
|-------|-----------|
| Web framework | Next.js 16 App Router, React 19, TypeScript (strict), Tailwind CSS v4 |
| Database | PostgreSQL 16, raw parameterised SQL via `pg` (no ORM), SQL migrations |
| Payments | Stripe Checkout + webhooks, or a built-in simulated provider |
| Documents | pdf-lib (agreement PDFs), sharp (image processing, EXIF stripping) |
| Messaging | nodemailer (SMTP), web-push (VAPID), database outbox |
| Auth | argon2id, database sessions, TOTP MFA |
| Deployment | Docker multi-stage images built off-server (app, cron, tools), Docker Compose with per-container memory limits, Caddy. Sized for 1 vCPU / 1 GB (HOSTING.md) |
| Tests | Vitest (unit + integration on real Postgres), Playwright (E2E, desktop + mobile emulation) |

## 2. Source layout
```
src/
  app/
    (site)/        public pages: home, rvs, rvs/[slug], book, pay, account, guides, blog, faq, policies, ...
    (auth)/        login, register, reset, MFA setup/verify, server actions
    admin/         owner dashboard: today, bookings, calendar, fleet, pricing, finance, customers,
                   inquiries, content (CMS), agreements, analytics, settings, audit
    api/           JSON + file endpoints: availability, quote, analytics, files, push, agreements,
                   account (export), admin, cron/*, stripe/webhook
    robots.ts, sitemap.ts, manifest.ts      generated per request
  lib/             all business logic (server-only):
    booking.ts     holds, approval, cancellation, launch interlock (bookingBlockers / liveBookingBlockers)
    pricing.ts     pure quote engine (rates, rules, fees, extras, taxes, discounts, payment schedule)
    payments.ts    checkout, settlement, refunds, deposits, webhook processing, live-key interlock
    agreements.ts  template rendering, snapshot + sha256, signature, PDF
    auth.ts        passwords, sessions, cookies, admin/MFA guards
    totp.ts, crypto.ts, ratelimit.ts, audit.ts, privacy.ts (export/anonymise)
    notify.ts      outbox, email, push, dedupe
    analytics.ts, reports.ts   cookieless events, funnel, finance reports
    storage.ts, media.ts       private file storage, image processing (responsive sizes made at upload)
    content.ts, markdown.ts, seo.ts, settings.ts, dates.ts (Pacific time), money.ts, jobs.ts
  components/      UI components (booking widget, calendars, signature pad, PWA registration, ...)
db/migrations/     0001_init.sql (schema), 0002_totp_replay.sql
scripts/           migrate.mjs, seed, seed-content, backup.sh, restore.sh, ship-images.sh, icons
public/sw.js       service worker (offline rules)
deploy/            Caddyfile, crontab, cron-start.sh
tests/             unit/, integration/, e2e/
```

## 3. Request flow and rendering
- **Public data pages** render on the server per request (`dynamic = "force-dynamic"`), so prices, availability and the indexing mode are always current. Builds need no database: the database pool is created lazily.
- **Forms** use Server Actions, validated with zod. Each action re-checks authentication and authorisation on the server.
- **Owner actions** go through one wrapper (`src/app/admin/_lib.ts`) that enforces owner role + MFA, maps known errors to messages and writes the audit log.
- **Dates** are `YYYY-MM-DD` strings in the business's timezone (America/Los_Angeles). Money is integer cents; percentages are basis points.

## 4. Booking lifecycle
```
request ──▶ pending (dates held 48 h) ──owner approves──▶ approved (48 h to pay) ──payment──▶ confirmed
   │              │ expires / declined                         │ expires                       │
   │              ▼                                            ▼                               ▼
   │          dates released                              dates released          balance, deposit, agreement,
   │                                                                              documents ─▶ in progress ─▶ completed
   └─ (optional) auto-confirm skips owner approval
```
- **Double-booking is impossible at the database level.** Every hold or booking writes a row to `occupancy`, protected by the exclusion constraint `occupancy_no_overlap` (`EXCLUDE USING gist (vehicle_id WITH =, period WITH &&) WHERE (active)`). The concurrency test fires 8 simultaneous requests and exactly 1 succeeds.
- Turnaround days are added to the occupied period. Expired holds are released by the cron job and also on every write.
- **Launch interlock:** with `SITE_MODE=live`, requests are refused until pricing is confirmed, policies are approved, an agreement template is approved and the vehicle is verified.

## 5. Payments
- `PAYMENTS_MODE=simulated` (development and preview) or `stripe`. Both run the **same settlement code**.
- Each charge has a `payments` row; a partial unique index allows only one pending payment per booking and purpose. Stripe calls use idempotency keys, and an open checkout is reused rather than duplicated.
- Webhooks: signature verified, deduplicated in `webhook_events`, amount checked against the expected amount (rolled back on mismatch). A late payment for dates someone else now holds is flagged for refund instead of double-booking.
- **Live-payment interlock:** live Stripe keys are refused unless `ALLOW_LIVE_PAYMENTS=yes` **and** `SITE_MODE=live`.
- No card data ever touches the server (Stripe-hosted checkout).

## 6. Security model (details: SECURITY.md)
- Roles: `customer`, `owner` (admin). Every private route checks role on the server; customers can only reach their own bookings and files.
- Sessions: random token in an httpOnly, SameSite=Lax cookie (`Secure` in production); only the token's sha256 is stored.
- Owner MFA (TOTP): required by default; always enforced once enrolled; codes are single-use.
- Rate limits stored in Postgres on login (per IP and per email), MFA codes, registration, password reset, booking requests, inquiries, quotes, availability, uploads and analytics.
- Uploads: content-sniffed (magic bytes), stored outside the web root, served `no-store` after an access check.
- CSP and security headers; Markdown sanitised; CSV exports protected against formula injection.

## 7. Offline / PWA
- Installable manifest with maskable icons and app shortcuts ("My trips", "Owner dashboard", "Our RVs").
- Service worker (`public/sw.js`): allowlisted **public** pages are cached for offline reading. **Private pages and availability are network-only** and are never served from cache. An offline page is shown instead, and an E2E test asserts this.

## 8. Scheduled jobs
The `cron` container calls authenticated endpoints (`CRON_SECRET`) for:
- hold and payment-window expiry;
- balance and pickup reminders;
- the weekly owner report;
- cleanup, including 25-month analytics retention;
- the nightly backup.

## 9. Data model (36 tables; full DDL in database-schema.sql)
| Group | Tables |
|-------|--------|
| People and access | users, sessions, password_resets, rate_limits, audit_logs |
| Fleet | vehicles, vehicle_photos, vehicle_owners (revenue share %), media |
| Pricing | rate_rules, fees, extras, taxes, promo_codes |
| Bookings | bookings, occupancy (exclusion constraint), booking_events |
| Money | payments, refunds, webhook_events, expenses, owner_payouts |
| Agreements and files | agreement_templates, agreements (snapshot + hash + signature), documents |
| Messaging | notifications (outbox + dedupe key), push_subscriptions, inquiries |
| Website content | content_blocks, posts, faqs, testimonials (permission constraint), seo_overrides\*, redirects\* |
| Analytics and config | analytics_events, settings |

\* Table exists; no admin UI yet (see ORGANIC-MARKETING.md, plan P1).

## 10. Environments and safety switches
| Setting | Preview (now) | Live (owner approval only) |
|---------|---------------|-----------------------------|
| `SITE_MODE` | `preview`: noindex, banner, no real requests on the public site | `live` |
| `PAYMENTS_MODE` | `simulated` | `stripe` (test keys first) |
| `ALLOW_LIVE_PAYMENTS` | unset | `yes`, only after a separate approval |
| `REQUIRE_ADMIN_MFA` | `yes` by default (`no` only in the local preview stack) | `yes` |
| `ALLOW_HTTP_PREVIEW` | `yes` only in the local preview stack | ignored in live mode |

All configuration comes from environment variables. `.env.example` lists them with placeholders; real values live only on the server.

## 11. Cloud deployment (Option A)
Same image and code as the VPS path. Differences are configuration only: `STORAGE_DRIVER=s3` (private R2 bucket via
signed S3 requests, `src/lib/storage.ts`), `PROXY_SHARED_SECRET` (origin lock in `src/proxy.ts`), `CLIENT_IP_HEADER`
(`src/lib/client-ip.ts`), `SECRETS_FILE` (one mounted secret, `scripts/load-secrets.mjs` loaded by `scripts/start.mjs`).
Scheduled work runs as two HTTP calls (`/api/cron/hourly`, `/api/cron/daily`) from Cloud Scheduler. All
notifications are sent inside the request, so nothing runs after the response, which matters because CPU is
throttled between requests. The domain is served by `deploy/cloudflare/worker.mjs`. Full runbook: CLOUD-DEPLOYMENT.md.
