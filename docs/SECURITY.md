# Security and privacy

## Authentication
- Passwords: **argon2id** (19 MiB memory, t=2). Minimum 10 characters, with common-password rejection.
- Sessions: random 256-bit token in an `httpOnly`, `SameSite=Lax` cookie (`Secure` in production). Only the **sha256 of the token** is stored. Owner sessions last 12 h, guest sessions 30 days. Sign-out deletes the server row.
- **Owner two-step verification (TOTP, RFC 6238)**: required by default (`REQUIRE_ADMIN_MFA` unset means required). The secret is stored AES-256-GCM encrypted with a key derived from `APP_SECRET`.
  - Once enrolled, MFA is **always** enforced. (Fixed during testing: previously it was skipped when enrolment was optional.)
  - Codes are **single-use** (replay protection via `totp_last_step`).
- Password reset: single-use, hashed, expiring tokens. Responses don't reveal whether an email exists.
- Every admin page, server action and admin API passes through `requireAdmin()` / `adminOrNull()` (role + MFA). Customers can access only their own bookings, agreements and files; anything else returns 404.

## Rate limits (stored in Postgres, so they survive restarts)
Login per IP and per email · registration per IP · MFA attempts per user (10 per 15 min) · password reset · booking requests per user and IP · uploads per user · contact form per IP · public `quote` / `availability` / `analytics` APIs per IP.

## Payments
- No card data ever touches this server: payment uses **Stripe-hosted Checkout**. In development, a clearly labelled simulated checkout uses the same settlement code.
- **Duplicate prevention**:
  - a partial unique index allows only one pending payment per booking and purpose;
  - open checkouts are reused;
  - Stripe idempotency keys are used;
  - `webhook_events` primary key: each event is processed once;
  - settlement only transitions `pending` rows.
- Webhook signatures are verified. **Amounts are re-checked** against what was requested, and a mismatch is rejected, rolled back and audited.
- **Live-payment interlock**: live keys are refused unless `ALLOW_LIVE_PAYMENTS=yes` **and** `SITE_MODE=live`, and the simulated checkout is disabled on a live site.
- **Launch interlock**: on a live site, booking requests are refused until pricing, policies, an agreement template and the RV's details are approved or verified.

## Files
- Uploads are type-checked by **magic bytes**: JPEG, PNG, WebP, HEIC, PDF only; 10 MB max.
- Private files are stored outside the web root and served only by `/api/files/[id]` after an ownership check, with `Cache-Control: private, no-store`.
- Public images are re-encoded with sharp to WebP and **metadata (including GPS) is stripped**.
- Photo uploads require the owner to confirm ownership or permission.

## Web hardening
- CSP (`default-src 'self'`, `frame-ancestors 'none'`, Stripe allowed for redirects), `nosniff`, Referrer-Policy, Permissions-Policy, HSTS (1 year; owner may add `preload` later), `noindex` plus `no-store` on admin, account and API.
- Server Actions use Next's built-in origin checks. The only state-changing JSON API used by signed-in users (push subscription) also checks `Origin`; the other public APIs are read-only or anonymous analytics. The Stripe webhook verifies Stripe's signature.
- The Markdown renderer escapes all HTML and only allows http(s), mailto, tel and relative links (unit-tested against XSS). Agreement variables are escaped the same way.
- CSV exports neutralise spreadsheet formula injection.
- **Known trade-off**: `script-src` includes `'unsafe-inline'` because Next.js inlines its bootstrap scripts. A nonce-based CSP is possible but forces fully dynamic rendering; noted as a future hardening step.

## Service worker and offline
- Only allowlisted **public** pages and static assets are cached.
- `/admin`, `/account`, `/api`, `/book`, `/pay` and the auth pages are network-only and never cached.
- **Availability is never served from cache**: when offline, the booking widget says availability can't be confirmed (covered by an automated test).

## Audit and data protection
- `audit_logs` records: sign-ins, MFA events, failed MFA, booking decisions, refunds, deposit capture and release, settings and pricing changes, template approvals, data exports and deletions. Visible in Admin → Audit.
- **Data export**: customers can download their data as JSON (Account page).
- **Deletion**: customers can delete their account. Personal data is anonymised; booking and payment records are kept as required for tax.
- Analytics are **cookieless**: daily-rotating HMAC visitor ID, no IP stored, bots filtered, 25-month retention.
- Backups are created with `umask 077`. Off-site copies should go to a private bucket.

## Secrets
- Secrets live only in environment files (`.env.local`, `.env.production`), which `.gitignore` excludes. `.env.example` contains placeholders only.
- The repository was checked before each commit: no keys, tokens or passwords are committed. The seed refuses default test passwords in production.

## Resource exhaustion (small server)
- The on-demand image resizer (`/_next/image`) is disabled: it could be driven out of memory by anonymous requests. Photo sizes are generated once, at upload, by the owner.
- Each container has a memory limit, the Node heap is capped and logs are size-capped, so one runaway component cannot take down the database or fill the disk.
- Database connection waits time out after 10 s (no indefinite hangs). A development and test guard rejects pool queries made inside a transaction (a deadlock pattern).

## Cloud deployment (Option A)
- **Origin lock** (`src/proxy.ts`): with `PROXY_SHARED_SECRET` set, the app answers only requests carrying the Worker's secret (constant-time comparison); anything sent straight to the `*.run.app` address gets 403 before any database or storage work. `/api/cron/*` is exempt and keeps its own `CRON_SECRET`.
- **Client IP**: the visitor address comes from the header set by the trusted front (`CLIENT_IP_HEADER`), which the Worker always overwrites. Without it, the right-most X-Forwarded-For entry minus `TRUSTED_PROXY_HOPS` is used. The visitor-controlled left-most entry is never trusted.
- **Secrets**: one Secret Manager secret, mounted read-only as a file. Never stored in plain service settings, images or Git. `cloud.env` and `wrangler.toml` are git-ignored.
- **R2**: private bucket, API token limited to that bucket, no public URL. Private documents are served only through the app's access checks.
- **Backups** are encrypted with AES-256 (gpg) **before** leaving the runner, so Backblaze cannot read customer data; the passphrase is kept offline.
- **Least privilege**: the Cloud Run service runs as a dedicated service account with access to its one secret only; Neon backup role read-only; R2 backup token read-only.
- **Edge cache** stores only `/media/*` and `/_next/static/*` responses marked public with no cookies; pages, account, admin and API responses are never cached.

## Not yet done (recommendations)
- External penetration test or review before accepting real payments.
- Rotate `APP_SECRET` procedure (re-encrypt TOTP secrets) is not automated.
- Encrypted-at-rest storage for private documents relies on server disk encryption (enable it at the VPS provider if offered). R2 and Neon encrypt data at rest by default (*verify*).
- Account-lockout notifications to the owner after repeated failed sign-ins (rate-limited, but not alerted).
