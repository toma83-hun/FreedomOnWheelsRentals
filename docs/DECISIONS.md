# Key decisions (and why)

| # | Decision | Reason | Trade-off |
|---|----------|--------|-----------|
| 1 | **Next.js 16 (App Router) + TypeScript**, single codebase for site, account, admin and APIs | Server rendering for SEO, one deployable unit, strong typing | Framework churn: AGENTS.md notes breaking changes in this version |
| 2 | **PostgreSQL with raw, parameterised SQL** (no ORM) | Exclusion constraints, partial unique indexes and row locks are the heart of booking safety; explicit SQL is easy to review | More hand-written queries |
| 3 | Double-booking prevented **in the database** (`EXCLUDE USING gist (vehicle_id WITH =, period WITH &&) WHERE active`) | Application checks alone race under concurrency; the constraint cannot be bypassed | Requires `btree_gist` extension |
| 4 | Money in **integer cents**, percentages in **basis points**, dates as `YYYY-MM-DD` strings | No floating-point or timezone drift; business timezone America/Los_Angeles for "today" and display | — |
| 5 | **Request → approval** default, auto-confirm optional | Owner wants control over who rents a $100k+ vehicle | Slower than instant booking; holds keep dates safe meanwhile |
| 6 | **Stripe-hosted Checkout** (no card fields on our pages) | PCI scope minimal (SAQ A), Apple/Google Pay for free | Redirect to Stripe |
| 7 | Deposits: **authorization hold** by default, charge-and-refund or manual as alternatives | No money moves unless damage; holds expire ~7 days, so collected 1 day before pickup | Long trips may need charge-and-refund |
| 8 | **Simulated payment provider** in development | Full flow testable without keys or money; same settlement code path | Must still be validated with Stripe test mode |
| 9 | Two **interlocks**: live payments need `ALLOW_LIVE_PAYMENTS=yes` + live site; live bookings need owner approvals | Enforces "nothing goes live without explicit owner approval" in code, not just process | — |
| 10 | ~~Self-hosted on one VPS with Docker Compose~~ superseded by #18 (still supported as the fallback) | About $6/month (1 GB server, measured sufficient), data ownership, no commercial-use restrictions | Owner (or a helper) maintains a server; backups scripted |
| 11 | Every data-driven page **rendered per request**; builds need no DB | Prices, content and indexing mode change at runtime; simpler CI/Docker | Slightly more server work per view (negligible at this scale) |
| 12 | **Cookieless first-party analytics** | Privacy-friendly, no consent banner needed for analytics, free, measures AI-assistant referrals | Less detail than third-party tools |
| 13 | **Service worker allowlist**: public pages cache for offline, private never, availability network-only | Meets "never present cached availability", protects personal data | Offline mode is read-only |
| 14 | Original **SVG illustrations** until owner photos are supplied | Only owner-authorised imagery may be used | Less photographic appeal until photos arrive |
| 15 | Unverified facts kept as **flagged drafts** (pricing, specs, generator claim, policies) | No invented business information; owner confirms each | Visible "preview" notices until confirmed |
| 16 | **Custom TOTP** implementation (tested against RFC vectors) | Popular library's API broke; tiny, auditable code | Must be maintained in-house |
| 17 | Owner revenue share as **basis points per owner** | Supports 60/40 or any split, multiple owners, no hardcoding | — |
| 18 | **Option A hosting (owner-approved 2026-12-04): Cloud Run + Neon + R2 + Resend, $0/month target** | Zero recurring cost; scales to zero; managed services | Four free-tier vendors; a card on file at Google (and likely Cloudflare R2); some costs cannot be hard-capped (CLOUD-DEPLOYMENT.md §3) |
| 19 | **Custom domain through a Cloudflare Worker**, not Google's load balancer or domain mapping | Load balancer costs about $18+/month; domain mapping is preview-only. The Worker is free, and its daily cap limits traffic to Cloud Run | One more small component; origin lock needed so the run.app address cannot bypass it |
| 20 | **Backups at a third company** (Backblaze B2), encrypted before upload, restore-tested every night | Independent of Google, Neon and Cloudflare; the provider cannot read the data | The passphrase must be kept safely offline |
| 21 | **Keep the VPS path working** (local storage default, proxy features off unless configured) | Moving to a $5 VPS later needs configuration and a restore, not a rewrite | Two documented deployment paths |
