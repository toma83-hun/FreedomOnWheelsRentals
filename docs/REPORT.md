# FreedomOnWheels Rentals: final development report

Prepared for the owner and for independent technical review. Date: 2026-12-04. Repository: local Git on `main`, not yet on GitHub (no authorised access in this session; see GITHUB-SETUP.md). A Git bundle and a source zip with full history are delivered separately.

---

## 1. Executive summary
A complete direct-booking platform has been built and tested in **private preview mode**. It includes:
- the customer website
- the booking engine with database-level double-booking prevention
- the payments layer (simulated provider plus Stripe integration code)
- digital agreements with e-signature and PDF
- customer accounts and the owner dashboard
- an installable PWA, SEO foundations, analytics, security controls, backups and Docker deployment

**Nothing is live.** Live bookings and live payments are disabled and blocked by code-level interlocks until the owner approves. Remaining work is mostly owner input (facts, photos, prices, policies, legal review) and verification with real external services (Stripe test mode, email, real phones).

## 2. Constraints honoured
| Constraint | How |
|-----------|-----|
| No invented business info | Unconfirmed values are flagged drafts (pricing "preview", RV "being verified", generator claim off, policies and agreement DRAFT, driver age a labelled placeholder). Structured data omits prices until confirmed. |
| Owner-authorised content only | No marketplace photos; original SVG artwork; photo upload requires an ownership/permission checkbox. |
| Marketplaces as content sources only | No Outdoorsy/RVshare links, redirects or branding on customer pages (code-searched). Names appear only in admin as a "booked via" label. |
| No insurance recommendations | Insurance requirement is free text set by the owner. |
| No live payments or bookings | Live-key interlock + launch interlock (both automated-tested). |
| No purchases, deployment, ads or paid services | None made. Docker built and run only inside the dev container. |
| No changes to the trading project | Not touched; this project lives in its own directory and its own databases (`fow`, `fow_test`). |
| No secrets in Git | `.env*` ignored, `.env.example` placeholders only; checked before commits. |
| No fake reviews or locations, no rank promises, no mass AI content | Testimonials require confirmed permission to publish; service-area business; two draft guides only. |

## 3. Architecture
- **Stack**: Next.js 16 (App Router, React 19, TypeScript, Tailwind v4) · PostgreSQL 16 (raw parameterised SQL) · Stripe Checkout · web-push · nodemailer (SMTP) · pdf-lib · sharp · argon2.
- **Single deployable app**: public site, customer account, owner dashboard, APIs, cron endpoints.
- Server Actions for forms; route handlers for JSON, files, webhooks and cron.
- **Rendering**: data-driven pages render per request (fresh prices and indexing mode); builds need no database. Docker: multi-stage, standalone output, non-root.
- Rationale for each choice: docs/DECISIONS.md.

## 4. Data model (db/migrations)
36 tables, including:
- users, sessions, vehicles, vehicle_owners (revenue share in basis points), rate_rules, fees, extras, taxes, promo_codes
- bookings, **occupancy** (exclusion constraint), booking_events, payments (one-pending partial unique index), refunds, webhook_events
- agreement_templates and agreements (snapshot + hash), documents, notifications (outbox + dedupe), push_subscriptions
- expenses, owner_payouts, analytics_events, audit_logs, CMS tables

Money is stored in cents, percentages in basis points, and dates as `YYYY-MM-DD`.

## 5. Customer website
16+ public pages:
- home, fleet, RV detail, how it works, FAQ, about, contact, guides, blog
- reviews (empty until genuine reviews exist), policies, terms, privacy
- San Diego service-area page, install page

Other characteristics:
- Premium design using original artwork.
- Live availability calendar and itemised quote.
- Accessible: Lighthouse 100 on audited pages.
- Responsive down to 320 px.

## 6. Booking engine and pricing
**Workflow:**
- Request → 48 h hold → owner approves → 48 h payment window → confirmed. Auto-confirm is optional.
- Holds expire automatically (cron + on-write cleanup).
- **Overlaps are impossible at the DB level.** 8 concurrent requests produce exactly 1 booking (tested).

**Pricing:**
- Base and weekend rates; seasonal, event and holiday rules with priority and minimum nights.
- Fees (flat, per night, per mile, %), extras, taxes on taxable lines only.
- Promo codes; returning-guest and length-of-stay discounts with a no-stacking option.
- Reservation % + balance due date, or pay-in-full near pickup.

**Policy and owner tools:**
- Tiered cancellation refund suggestions; lead-time and advance windows; turnaround days.
- Owner manual bookings, date changes and calendar blocks.

## 7. Payments
**Provider:**
- `PAYMENTS_MODE=simulated` (dev) or `stripe`.
- Stripe Checkout sessions with idempotency keys; reuse of open checkouts.

**Duplicate and integrity protection:**
- One pending payment per booking and purpose (unique index).
- Webhook signature verification and per-event dedupe.
- Amount verification, with rollback on mismatch.
- A late payment that conflicts with someone else's booking is flagged for refund instead of double-booking.

**Owner operations:**
- Refunds (partial or full); deposits via authorization hold (capture or release within ~7 days), charge-and-refund, or manual records (cash, check, Zelle).

**Verification status:** verified with the simulated provider and synthetic Stripe events. **A Stripe test-mode run is still required.**

## 8. Agreements and documents
- Versioned templates with variables, approved by the owner.
- Each booking gets a rendered snapshot plus a sha256 hash.
- The signer draws a signature, types their name and gives consent; IP, user agent and timestamp are recorded.
- PDF download for the guest and the owner.
- On the live site, signing is blocked until a template is approved.
- Uploads (license, insurance) are content-sniffed, stored privately and reviewed by the owner.
- **The agreement text is a draft requiring attorney review.**

## 9. Customer account
- Registration (with optional, separate marketing consent), sign-in, password reset.
- Trips list, booking timeline, paying the balance, cancelling, documents, agreements.
- **Data export** (JSON) and **account deletion** (anonymisation; financial records kept).

## 10. Owner dashboard
Phone-friendly, with a bottom navigation bar on mobile. Sections:
- **Today**, **Bookings** (approve, decline, payments, refunds, deposits, documents, notes, history), **Calendar** (per-RV month grid + fleet timeline + blocks)
- **Fleet** (details, specs, photos with EXIF stripping, verified flag), **Pricing**
- **Finance**: revenue, expenses, utilisation, **configurable multi-owner revenue share** (e.g. 60/40), payouts, CSV
- **Customers**, **Inquiries**, **Website CMS**, **Agreements**, **Analytics**, **Settings**, **Audit log**

## 11. PWA, notifications, offline
- **PWA**: manifest with maskable icons, an install page, and update handling. A first-visit reload bug was found and fixed.
- **Owner alerts**: push to every owner device, with email fallback.
- **Customer messages**: email + push.
- **Delivery records**: every message is stored in an outbox with dedupe keys (no duplicate alerts on webhook replays, which is tested).
- **Offline**: public pages are cached; private pages and availability are never served from cache. An automated test asserts that offline availability is not presented as current.
- **Not yet verified**: real email and push delivery need SMTP and VAPID keys.

## 12. SEO, local SEO and AI search
- **Indexing**: preview mode is fully `noindex`. Live mode serves robots and sitemap; the sitemap lists only pages with content.
- **Metadata**: canonical URLs, Open Graph.
- **Structured data**: AutoRental/LocalBusiness as a service-area business; Vehicle; Offer only after pricing is confirmed; Breadcrumb, FAQ, HowTo, Article.
- **Local**: one honest San Diego service-area page and no doorway pages.
- **AI search**: server-rendered factual pages, and AI-assistant referral tracking.
- **Lighthouse (live mode, local)**: SEO 100, Performance 92–95.
- **Plan and checklist**: docs/SEO.md and docs/CONTENT-ROADMAP.md.

## 13. Analytics
First-party and cookieless:
- daily-rotating HMAC visitor ID; no IP stored; bots filtered
- source classification: organic search, AI assistant, social, email, referral, UTM
- booking funnel (view → quote → request → checkout → payment)
- 25-month retention

## 14. Security and privacy
**Authentication:**
- argon2id passwords; hashed session tokens in httpOnly cookies.
- **Owner MFA**: required by default; enforced whenever enrolled; codes single-use.

**Abuse controls and auditing:**
- Postgres-backed rate limits on every sensitive endpoint.
- Audit log of about 50 action types.

**Web hardening:**
- CSP and security headers; magic-byte upload checks; private files served `no-store`.
- XSS-safe Markdown; CSV-injection-safe exports.

**Payments and data:**
- No card data stored; data export and deletion.

**Known trade-offs:** `'unsafe-inline'` scripts (Next.js bootstrap) and no external pen test yet.

Details: docs/SECURITY.md.

## 15. Testing evidence (details: docs/TESTING.md)
| Type | Result |
|------|--------|
| Unit (Vitest) | **27/27 pass**: pricing engine, TOTP, XSS, analytics, crypto |
| Integration (real Postgres) | **14/14 pass**: concurrency, holds, idempotency, webhooks, interlocks, cookie security |
| End-to-end (Playwright, desktop + emulated Pixel 7) | **14/14 pass** (2 intentional desktop-only skips): full booking lifecycle, access control, offline safety, MFA, funnel analytics |
| Build / Docker / backup-restore / Lighthouse / lint / types | all pass |
| **Simulated only** | Stripe (simulated provider + synthetic webhooks), phones (emulation) |
| **Real-device / real-service** | **None yet.** Not possible in this environment: no Stripe keys, SMTP, VAPID keys or physical devices. |

Testing found and fixed 9 bugs, including an **MFA bypass**, **TOTP replay** and a **cron secret not reaching jobs** (full list in TESTING.md).

## 16. Deployment and operations
- Docker Compose stack: app + PostgreSQL + Caddy (auto-HTTPS) + cron/backup container; a `tools` profile handles migrations and seeding.
- Nightly verified `pg_dump` + file archive with 14-day rotation and an optional off-site copy. The restore script is tested.
- Release, rollback and launch sequence: docs/DEPLOYMENT.md.
- **Not deployed anywhere.**

## 17. Costs
Estimated **~$15–17/month** (VPS + snapshots + domain; everything else on free tiers or $0; revised after checking 2026 prices, see HOSTING.md). Prices must be re-checked before purchase. Stripe charges per transaction only. Details: docs/COSTS.md.

## 18. Not done / limitations (honest list)
1. Stripe **test-mode** end-to-end run (keys needed), including deposit hold, capture and release.
2. Real **email** and **push** delivery (SMTP/VAPID needed).
3. **Real-device** testing (iOS/Android install, push, finger signature, camera upload).
4. *(Out of scope by owner decision, not a gap)*: calendar sync with marketplaces. The owner manages calendars manually using "external" blocks. Insurance is handled by the owner. Paid advertising is prohibited.
5. **SEO override editor** and **redirect manager**: tables exist, no admin UI. Prioritised plan: ORGANIC-MARKETING.md.
6. File storage is local disk only (an S3/R2 driver is not implemented; backups cover files).
7. No `APP_SECRET` rotation tooling; no external penetration test.
8. Legal texts and agreement are **drafts**; the 2012 Winnebago has no verified data and stays hidden.
9. The full Compose stack (Caddy TLS, cron container) was not run end-to-end here; components were tested individually.

## 19. Owner decisions and inputs required
Consolidated in **docs/OWNER-INPUTS.md**: business contact details, RV fact verification and photos, all prices, fees, taxes and deposit, cancellation and rental policies, legal review, service accounts (Stripe test, SMTP, VAPID, Search Console, Google Business Profile), and the hosting purchase decision. The two explicit go-live approvals (public site; separately, live payments) remain with the owner.

## 20. Guide for independent review
**Suggested review order:**
1. `db/migrations/0001_init.sql` (constraints).
2. `src/lib/booking.ts` (holds, approval, interlock).
3. `src/lib/payments.ts` (checkout, settlement, webhooks, interlock).
4. `src/lib/pricing.ts` + `tests/unit/pricing.test.ts`.
5. `src/lib/auth.ts` + `src/app/(auth)/actions.ts` (sessions, MFA).
6. `public/sw.js` (caching rules).
7. `tests/integration/booking.test.ts`, `tests/e2e/*.spec.ts`.

**To run**: README quick start, then `npm test` and `npm run test:e2e`.

**Questions worth challenging:**
- Is a 7-day authorization hold acceptable for the deposit timing?
- Should 'unsafe-inline' be removed via nonces?
- Is per-request rendering fast enough on the chosen VPS?
- Are the cancellation tiers and the 30% reservation payment right for this business?

## 21. Assignment #002 update (source preservation, review package, preview)
| Item | Result |
|------|--------|
| GitHub private repository | **Not created: blocked.** This session has no authorised GitHub access (no account connected; the command-line token was invalid). Owner steps: GITHUB-SETUP.md (about 3 minutes). |
| Source backup with full Git history | Git bundle + source zip + SHA-256 checksums, regenerated at the final commit. Restored into a fresh folder and re-tested. |
| Secrets scan | Full history scanned before packaging: no keys, tokens, private keys, passwords or real customer data. `.env.example` contains placeholders only. Its sender address was changed to `example.com` because the business domain is not owned. |
| Private preview | No public link: that would require public deployment. Instead: (1) a one-command **local private preview** (`docker-compose.preview.yml`, bound to this computer only, simulated payments, noindex), tested with the E2E suite; (2) a **walkthrough gallery**: 4 videos and 48 desktop/phone screenshots of every requested area. See PREVIEW.md. |
| Scope corrections | Marketplace calendar sync: out of scope by owner decision. Insurance: owner-handled. Paid ads: prohibited. STATUS and REPORT updated. |
| Organic marketing review | ORGANIC-MARKETING.md. **Found and fixed a real bug**: the booking funnel's "price quote" step was never recorded. Missing items: SEO management UI and redirect manager (≈2 days, recommended before launch). |
| Hosting | *Superseded by section 22:* the 1 GB / $6 server is measured sufficient. |
| Owner checklist | OWNER-CHECKLIST.md: plain English, every suggestion marked NOT APPROVED. |
| Other fixes | The public RV page no longer shows an unapproved "Drivers must be 25+" (the minimum age is now unset until the owner decides). The session cookie may drop `Secure` only in the local http preview, never in live mode (tested). |

## 22. Hosting revision: smallest suitable server (measured)
The owner did not approve $15–20/month, so the application was optimized for and measured on **1 vCPU / 1 GB RAM / 25 GB SSD**. Full evidence: HOSTING.md.
- **Result: 1 GB is sufficient.** The whole stack peaked at **264 MiB** of a ~700 MiB container budget. That covered realistic traffic, booking races (exactly one winner), 209 signed webhook events, agreement PDFs, admin work, 12 MP photo uploads, a stress test at about 13× realistic traffic (0 errors) and a 10-minute soak with no memory growth. There were no out-of-memory kills or restarts.
- **Recommendation:** DigitalOcean 1 GB droplet, San Francisco, **$6/month** (+$1.20 optional weekly backups), or Vultr or Linode at $5. Hetzner is not cheaper for a US business. AWS Lightsail's $5 plan has only 512 MB, which is too tight. **Nothing was purchased.**
- **Optimizations:**
  - upload-time image sizes replaced the memory-hungry on-demand resizer;
  - Node heap and malloc tuning;
  - small-server PostgreSQL settings with durability unchanged;
  - per-container memory limits;
  - capped logs;
  - images built off-server and shipped over SSH (`scripts/ship-images.sh`);
  - leaner production image.
- **Real bugs found while doing this, all fixed** (TESTING.md 10–16):
  - booking-request pool deadlock;
  - an image-resizer out-of-memory crash, also a denial-of-service vector;
  - off-site backups that never ran;
  - a cron start-up internet dependency;
  - silently failing large uploads;
  - photo delete breaking a blog cover;
  - old archives in the production image.
- **Limits:** emulated with kernel limits rather than on a real droplet; OS overhead estimated; shared-vCPU speed may differ; swap not tested. A 2 GB server (~$12) is the fallback **only if** monitoring after launch shows a need.

## 23. Option A implementation (owner-approved free cloud hosting)
The application now also runs on Google Cloud Run + Neon + Cloudflare R2 + Resend, with a free Cloudflare Worker for
the domain and encrypted nightly backups to Backblaze B2. It was tested after simulated scale-to-zero, including
reservations, webhooks, PDFs, file storage, scheduled jobs, email and outages. Four bugs were found and fixed, among
them a crash when the database drops idle connections. The VPS path still works unchanged. **Not deployed, nothing purchased;
live bookings and payments remain off.** Full consolidated report: **docs/OPTION-A-REPORT.md**. Runbook and
spending protections: **docs/CLOUD-DEPLOYMENT.md**.

