# Project status

**Mode: private preview.** Not deployed. Live bookings and live payments are **disabled** and blocked by two software interlocks. All data is test data.

**Launch readiness (Dec 5, 2026):** see [LAUNCH-READINESS.md](LAUNCH-READINESS.md) for the direct-booking release: what changed, test results, the owner decisions and connections still needed, rollback, and the post-launch backlog.

**Assignment #005 (Dec 5, 2026):** owner can now switch online booking on/off (enforced on the live site, with a status panel listing what's still missing), add "when applicable" after-trip fees, reorder photos, and edit the fuel/propane rule. The proposed defaults ($1,000 deposit, 100 mi/night, $0.45/mi, unlimited generator, $30/night pet fee, $100 dumping fee, fuel/propane rule, owner approval) are filled in as **unapproved drafts**. The one owner list is [OWNER-CHECKLIST.md](OWNER-CHECKLIST.md).

**Assignment #006 (Dec 5, 2026):** visual redesign (new logo and wordmark, white header, homepage pickup/return search, amenity-icon cards with "Available from", RV page with photo grid and facts, account and dashboard restyle, phone bottom bar). **Calendar & prices**: per-night prices, multi-select and range, set/adjust by %/$ /reset, blocking, last-minute discount, audit history; quotes itemize special rates, confirmed bookings keep their price and a changed quote is re-shown before a request is sent (unit, integration and 34 browser checks at desktop, 360 px and 412 px). **Photos**: folder upload with duplicate skipping and private full-size originals; the Outdoorsy import is an owner browser step (PHOTO-IMPORT.md) because Outdoorsy blocks this environment. Owner dashboard installs as its own phone app ("FOW Owner"). Launch order and every possible charge: [LAUNCH-SEQUENCE.md](LAUNCH-SEQUENCE.md).

Legend: ✅ built and verified by automated tests · 🟢 built, verified manually or by one-off checks · 🟡 built, but depends on an external service not yet connected · ⬜ not built

## Scope decisions (owner, Assignment #002)
These items are **out of scope by decision**. They are not unfinished work.
- **Marketplace calendar sync** (Outdoorsy, RVshare): the owner manages calendars manually.
- **Commercial insurance**: handled independently by the owner. The platform only shows the owner's own insurance wording and accepts document uploads; it never recommends, sells or arranges insurance.
- **Paid advertising**: prohibited. All marketing is organic (see ORGANIC-MARKETING.md).

## Customer website
| Feature | State |
|---------|-------|
| Home, Our RVs, RV detail (specs, amenities, gallery, policies), How it works, FAQ, About, Contact, Guides, Blog, Reviews, Policies, Terms, Privacy, San Diego landing page, Install page | ✅ render without errors (E2E) |
| Original illustrated artwork and placeholders (no unauthorised photos) | 🟢 |
| Live availability calendar and itemised quote in the booking widget | ✅ |
| "Preview pricing" / "being verified" notices while data is unconfirmed | 🟢 |
| Contact/inquiry form → owner alert and Admin → Inquiries | 🟢 |
| Accessibility (Lighthouse 100 on audited pages) and responsive layout down to 320 px | 🟢 |
| No marketplace links, redirects or branding on customer pages | 🟢 (code search) |

## Booking engine
| Feature | State |
|---------|-------|
| Request → owner approval → payment window workflow (auto-confirm optional) | ✅ |
| Holds with expiry (request hold 48 h, payment window 48 h, configurable) | ✅ |
| **Database-level double-booking prevention** (exclusion constraint, concurrency-tested) | ✅ |
| Seasonal, event and holiday rates with priorities and minimum nights; weekend rates | ✅ |
| Fees (flat / per night / per mile / %), extras, taxes, promo codes, returning-guest and length-of-stay discounts, stacking rule | ✅ |
| Reservation payment % + balance due date; pay-in-full near pickup | ✅ |
| Tiered cancellation refund calculation (suggested; the owner issues the refund) | ✅ (unit) |
| Turnaround days between rentals, min lead time, max advance window | ✅ |
| Owner manual bookings, date changes, calendar blocks (blocked / maintenance / external) | 🟢 |
| **Launch interlock**: live site refuses requests until pricing, policies, agreement and RV are approved | ✅ |
| Automatic calendar sync with Outdoorsy / RVshare | **Out of scope by owner decision** (not incomplete). The owner keeps calendars in step manually: record marketplace bookings here as "external" blocks or manual bookings. |

## Payments
| Feature | State |
|---------|-------|
| Simulated checkout (dev) through the same settlement code | ✅ |
| Stripe Checkout, webhooks (signature verified), idempotency, duplicate prevention, amount verification | ✅ logic and webhook dedupe tested with synthetic events · 🟡 **not yet run against Stripe test mode** |
| Refunds (full or partial), deposit authorization hold → capture / release (~7-day limit), charge-and-refund deposit, manual cash/check/Zelle records | 🟢 refunds verified (simulated) · 🟡 holds need Stripe test run |
| Live-key interlock (`ALLOW_LIVE_PAYMENTS=yes` + `SITE_MODE=live`) | ✅ |

## Agreements and documents
| Feature | State |
|---------|-------|
| Versioned, editable templates with variables; draft → approve | 🟢 |
| Per-booking agreement snapshot + sha256; drawn e-signature, consent, IP, user agent, timestamp | ✅ |
| PDF generation and download (customer and owner) | ✅ |
| Driver's license / insurance uploads with magic-byte checks; owner approve/reject | ✅ upload + access control · 🟢 review |
| Signing blocked on the live site until a template is approved | 🟢 |
| Legal text | ⚠ **DRAFT**: needs owner and attorney review |

## Customer account
Register, sign in, password reset, profile, trips, booking detail and timeline, pay balance, cancel, documents, agreements, **data export (JSON)**, **account deletion (anonymisation)**: ✅ core flows · 🟢 export/delete.

## Owner dashboard (mobile-friendly, bottom nav on phones)
| Area | State |
|------|-------|
| Today (requests, balances, upcoming, launch checklist) | 🟢 |
| Bookings list/detail, approve/decline, payments, refunds, deposits, documents, notes, history | ✅ approve/refund · 🟢 rest |
| Calendar: per-RV month grid + fleet timeline; blocks | 🟢 |
| Fleet: details, specs, amenities, rules, SEO fields, photo upload (sharp, EXIF stripped, permission checkbox), verified flag | 🟢 |
| Pricing: rates, rules, fees, extras, taxes, promos, confirm switch | 🟢 |
| Finance: revenue, refunds, expenses, utilisation, **multi-owner revenue share (configurable %, e.g. 60/40, not hardcoded)**, payouts, CSV export | 🟢 |
| Customers, Inquiries, Website CMS (blocks, FAQ, guides/blog, testimonials with permission gate), Agreements, Analytics (sources incl. AI assistants, funnel), Settings, Audit log | 🟢 |
| SEO override editor, redirect manager | ⬜ (tables exist, no UI; plan in ORGANIC-MARKETING.md) |

## Platform
| Feature | State |
|---------|-------|
| Installable PWA (manifest, icons, maskable), customer and owner modes, update handling | 🟢 · real-device install ⬜ untested |
| Offline: safe cached public pages, **never cached availability or private pages** | ✅ |
| Owner alerts: push → email fallback; customer email + push; outbox with dedupe | 🟢 logic · 🟡 email/push delivery needs SMTP/VAPID |
| Scheduled jobs (expiry, reminders, weekly report, cleanup) | 🟢 endpoints · cron container env fixed and quoting tested |
| Cookieless analytics with AI-assistant source detection | ✅ classification (unit) · 🟢 dashboard |
| Security: argon2id, sessions, **owner MFA (enforced when enrolled, single-use codes)**, rate limits, audit log, CSP/headers | ✅ |
| Backups + restore scripts, off-site copy via rclone | 🟢 round-trip tested; off-site copy restored into an empty DB with identical row counts |
| Docker images + Compose (app, Postgres, Caddy HTTPS, cron/backup), built off-server | 🟢 full compose stack run locally under a 1 vCPU / 1 GB budget with load, stress and soak tests (HOSTING.md); not deployed to a real server |
| **Cloud hosting (Option A: Cloud Run + Neon + R2 + Resend, $0/month target)** | 🟢 implemented, scale-to-zero harness passed (TESTING.md) · ⬜ **not deployed**: needs the owner's accounts (CLOUD-DEPLOYMENT.md) |
| Independent encrypted backups (GitHub Actions → Backblaze B2) with restore check | 🟢 scripts tested end-to-end locally · ⬜ workflow not yet run on GitHub |
| Future AI features | Ready by design: clean JSON data model, analytics events, CMS. No AI features built (none requested as functional). |

## Next steps (in order)
1. Owner completes **docs/OWNER-INPUTS.md** (facts, photos, pricing, policies, legal review).
2. Owner creates the free accounts and approves the steps in CLOUD-DEPLOYMENT.md §4 (no deployment happens before that).
3. Stripe **test-mode** run on a staging server (payments, deposit hold/capture/release, webhooks).
4. SMTP (Resend) + VAPID configured; real-device tests on iPhone and Android (install, push, signature, uploads).
5. Owner approval → `SITE_MODE=live`; later, separately, live payments.
