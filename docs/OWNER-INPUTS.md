> **Superseded 2026-12-05:** the single current list of owner actions is **OWNER-CHECKLIST.md**. This file is kept as technical background.

# Owner inputs needed (one consolidated list)

Nothing below has been purchased, created or activated. Each item says **where it goes**.
Secrets go only into the server's `.env.production` file (never into Git, chat or email).

## A. Business information (Admin → Settings / Website)
| # | Item | Why | Where |
|---|------|-----|-------|
| A1 | Business phone and public email | Contact page, footer, LocalBusiness schema, Google Business Profile consistency | Admin → Settings → Business |
| A2 | Business hours, pickup and return windows | Shown on RV pages and in policies | Admin → Settings |
| A3 | Should the San Marcos street address be public, or only a service area? | Local SEO: a home-based business should list a **service area**, not a street address | Admin → Settings (currently service-area only) |
| A4 | Social profile URLs (if any) | Footer and schema `sameAs` | Admin → Settings |
| A5 | Approve or replace the About page and homepage copy | Copy is a draft written from the facts you gave | Admin → Website |
| A6 | Founder or owner story (optional) | Builds trust, especially for AI-search answers about "who runs this" | Admin → Website → About |

## B. Fleet facts to verify
| # | Item |
|---|------|
| B1 | **2020 Fleetwood Fortis 33HB**: confirm the specs entered (length ~35 ft, sleeps, seatbelts, king bed, 1 full + 1 half bath, washer/dryer, 2 slides, tanks 100/50/50/80 gal, Onan 5.5 kW, dual Victron 3,000 W, solar wattage, battery capacity). Then tick **Verified** in Admin → Fleet. |
| B2 | **2012 Winnebago Adventurer**: all specs, amenities, photos, pricing. It stays **hidden** until you complete and activate it. |
| B3 | Generator usage allowance and per-hour overage (currently none is claimed; the generator claim is off). |
| B4 | Included equipment (kitchen kit, linens, hoses, chairs and so on) and any equipment that is **not** included. |
| B5 | Pet policy, smoking, festivals and events (Coachella, Burning Man and similar), off-road and dirt-road restrictions, geographic limits (Mexico?). |
| B6 | **Photos**: upload only photos you own or have written permission to use. The upload form requires you to confirm this. Marketplace photos are **not** used. |
| B7 | Confirm these are your listings (used only as a source of facts, never linked): outdoorsy.com/rv-rental/san-marcos_ca/2020_fleetwood_fortis_398356-listing and rvshare.com/rvs/details/1706166 |

## C. Pricing and policies (Admin → Pricing / Settings)
| # | Item | Current state |
|---|------|---------------|
| C1 | Nightly base and weekend rate | $299/night **draft placeholder**, marked "preview pricing" |
| C2 | Seasonal, holiday and event rates and minimum nights | none configured |
| C3 | Cleaning, prep, pet and delivery fees | created **inactive** at $0 |
| C4 | Sales and occupancy tax rates (ask your accountant) | inactive 0% placeholder |
| C5 | Mileage: included miles per night, overage per mile | 100 mi/night, $0.45/mi **draft** |
| C6 | Security deposit amount and method (authorization hold, charge-and-refund, or manual) | $0 / authorization hold |
| C7 | Reservation payment % and when the balance is due | 30% / 14 days before (defaults) |
| C8 | **Cancellation policy** tiers and text | example tiers, **not approved** |
| C9 | Minimum driver age and license requirements | **not set** (the site says only "a valid driver's license is required" until you decide) |
| C10 | Insurance requirements text (you arrange insurance yourself; this platform does not recommend products) | empty |
| C11 | Returning-guest and length-of-stay discounts, promo codes | none |
| C12 | Tick **Pricing confirmed** and **Policies approved** | both off (the live site blocks booking until on) |

## D. Legal (attorney review strongly recommended)
| # | Item |
|---|------|
| D1 | Rental agreement template: a v1 **draft** exists. Edit it, have it reviewed, then **Approve** it in Admin → Agreements. Signing on the live site is blocked until a version is approved. |
| D2 | Terms, Privacy and Policies pages: **drafts** shown with a DRAFT banner. The privacy draft describes what the software actually does; review it. |
| D3 | Privacy contact email for CCPA/CPRA requests. |

## E. Accounts and keys (only when you decide to proceed; all have free or no-monthly-fee options)
| # | Service | Needed for | Env variables |
|---|---------|-----------|---------------|
| E1 | **Stripe** account, **test mode** keys first | Real checkout testing | `STRIPE_SECRET_KEY` (sk_test_…), `STRIPE_WEBHOOK_SECRET` (whsec_…), `PAYMENTS_MODE=stripe` |
| E2 | Email sending (any SMTP provider with a free tier) | Booking emails, owner alerts fallback | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`, `OWNER_ALERT_EMAIL` |
| E3 | VAPID keys (generated locally with `npm run vapid`, free) | Push notifications | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |
| E4 | Server (VPS) and domain: **your purchase decision**; see COSTS.md | Hosting | `APP_URL`, `SITE_DOMAIN` |
| E5 | Google Search Console and Bing Webmaster verification codes (free) | SEO monitoring | `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION` |
| E6 | Google Business Profile (free; you must verify it yourself) | Local SEO | none |
| E7 | Optional off-site backup bucket (for example Cloudflare R2 free tier) | Backups | rclone remote config |
| E8 | Strong `APP_SECRET` and `CRON_SECRET` (generate: `openssl rand -base64 48`) | Encryption and cron auth | env |

## F. Explicit approvals required before launch
1. Approve pricing, policies and the agreement template (C12, D1).
2. Approve going public: set `SITE_MODE=live` (enables indexing and real booking requests).
3. **Separately** approve live payments: live Stripe keys **and** `ALLOW_LIVE_PAYMENTS=yes`. The software refuses live keys otherwise.
