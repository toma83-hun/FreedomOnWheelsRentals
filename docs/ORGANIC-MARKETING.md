# Organic marketing review: what is actually implemented

Prepared for Assignment #002. Every "Implemented" claim below was checked against the code on 2026-12-04, and the file is named so a reviewer can verify it.

**Ground rules (unchanged):**
- Organic only: **paid advertising is prohibited**.
- No ranking promises.
- No fake reviews, fake locations or mass-produced AI articles.

Legend:
- ✅ implemented and tested
- 🟢 implemented, checked manually
- 🟠 partly implemented
- ⬜ not implemented
- 👤 owner action outside the website (free accounts)

**Important context:** while the site is in preview, search engines are deliberately blocked. Nothing below has any effect in search until the owner approves `SITE_MODE=live` on a real domain.

---

## 1. Summary table

| Area | State | One-line verdict |
|------|:-----:|------------------|
| Google organic (technical SEO) | ✅ | Crawlable server-rendered pages, unique metadata, canonical URLs, sitemap, robots, fast pages (Lighthouse SEO 100 in live mode) |
| Local SEO | 🟢 | One honest San Diego service-area page and LocalBusiness/AutoRental markup without a street address. Service-area list is an **unapproved default** |
| Google Business Profile readiness | 🟢 + 👤 | The site supplies what the profile needs (consistent name, area, URL, page to link). The profile itself must be created and verified by the owner |
| Bing indexing | 🟢 + 👤 | Bing verification tag supported (`BING_SITE_VERIFICATION`); robots and sitemap are standard. Webmaster Tools account is owner-side. No IndexNow |
| Apple Business Connect readiness | 🟠 + 👤 | Nothing Apple-specific is needed in the site, and the logo and photos are usable. The listing itself is owner-side. Apple requires a verifiable business; a service-area business may have limited options there |
| Structured data | ✅ | AutoRental/LocalBusiness, Vehicle, Offer (only once pricing is confirmed), BreadcrumbList, FAQPage, HowTo, Article/BlogPosting. No Review markup until genuine reviews exist |
| XML sitemap | ✅ | `/sitemap.xml`, per request, lists only pages with content. Minor issue: static pages always report "modified now" |
| Page metadata | ✅ | Every public page has a title, description, canonical URL, Open Graph and Twitter card. Per-RV and per-post SEO fields in Admin |
| Search engine accessibility | ✅ | Server-rendered HTML, semantic headings, alt text, Lighthouse Accessibility 100, private areas excluded |
| AI search discoverability | 🟢 | Factual, crawlable pages plus schema. AI-assistant visits classified in analytics. No `llms.txt` (optional, not a standard) |
| Travel content infrastructure | 🟢 | CMS for guides, blog and FAQ with draft → publish, preview and a fact-check field. Two draft guides only, unpublished |
| Conversion tracking | ✅ (fixed in this review) | Cookieless funnel: visit → RV view → **quote** → request → checkout → payment. The quote step was broken and has now been fixed and tested |
| SEO management UI | ⬜ | Table `seo_overrides` exists; no admin screen |
| Redirect management | ⬜ | Table `redirects` exists; no admin screen and **no code reads it yet** |

---

## 2. Detail by area

### 2.1 Google organic (technical)
**Implemented:**
- **Rendering**: all public pages are server-rendered HTML, so content is visible to crawlers without JavaScript. Data pages render per request, so prices and the indexing mode are always current.
- **Indexing switch** (`src/app/robots.ts`, `src/lib/seo.ts`):
  - Preview: `Disallow: /` plus `noindex` on every page.
  - Live: crawling allowed. `/admin`, `/account`, `/api/`, `/book/`, `/pay/` and the sign-in pages are disallowed and `noindex`.
  - Automated E2E check: "preview site is not indexable".
- **Canonical URLs** come from `APP_URL` (`pageMeta()` in `src/lib/seo.ts`), which prevents duplicate URLs with tracking parameters.
- **Performance**: Lighthouse on mobile, local server: Performance 92–95, CLS 0. Images are optimised (sharp, responsive sizes), with no third-party scripts.
- **No thin pages**: the sitemap hides `/guides`, `/blog` and `/reviews` until they have content. The 2012 Winnebago stays hidden until its data is verified.

**Not implemented / limits:**
- Static pages give `lastModified: now` in the sitemap. That is harmless but uninformative; Google ignores unreliable dates.
- Image sitemap: none. Not needed at this size.
- Search Console is owner-side 👤. The `GOOGLE_SITE_VERIFICATION` env var outputs the verification tag (`src/app/layout.tsx`); DNS verification is an alternative.

### 2.2 Local SEO
**Implemented:**
- `/rv-rentals-san-diego`: one landing page for the real service area. It covers pickup in San Marcos, North County and San Diego County. **No doorway pages** per city.
- Business markup is a **service-area business**: locality, region and country only. A street address appears only if the owner enters one.
- Name, area and contact are taken from one settings record everywhere (Admin → Settings), so they can't drift between pages.

**Owner decisions pending (unapproved defaults):**
- The service-area list currently reads "San Diego County, North County San Diego, Carlsbad, Oceanside, Escondido, Vista, Southern California". It is a **placeholder**: the owner must confirm the area actually served.
- Phone and email are empty, so they are not shown or marked up. A business phone strongly helps local search and the Business Profile.
- The marked-up business description says "luxury RV and Class A motorhome rentals". It is hardcoded in `src/lib/seo.ts`, and the owner should approve the wording (see plan item P2).

### 2.3 Google Business Profile readiness
What the site already provides:
- the website URL
- a consistent business name and area
- a contact page
- a logo (`/icons/icon-512.png`) and a share image

**Owner steps 👤 (free):**
1. Create the profile as a **service-area business** and hide any home address.
2. Choose the category (e.g. "RV rental agency").
3. Complete verification (Google decides the method, often a video).
4. Add real photos and hours.

**Never** create extra profiles for places without a real location.

### 2.4 Bing indexing
- Standard robots and sitemap; the Bing verification meta tag comes from `BING_SITE_VERIFICATION`.
- Owner step 👤: set up Bing Webmaster Tools (it can import from Google Search Console) and submit the sitemap.
- Not implemented: **IndexNow**, a free, instant change notification used by Bing and others. It is small to add (plan item P4).

### 2.5 Apple Business Connect readiness
- No website code is needed. Apple Maps listings are managed in Apple Business Connect 👤.
- The site provides the URL, logo and consistent details.
- Apple's options for businesses without a public storefront are more limited than Google's. The owner should check eligibility when signing up. This is not something the website can solve.

### 2.6 Structured data (JSON-LD)
| Type | Where | File |
|------|-------|------|
| `AutoRental` + `LocalBusiness` | home, about, contact, San Diego page | `src/lib/seo.ts` |
| `Vehicle` (specs as `PropertyValue` / `QuantitativeValue`) | RV page | `src/app/(site)/rvs/[slug]/page.tsx` |
| `Offer` with `UnitPriceSpecification` | RV page, **only when the owner has confirmed pricing** | same |
| `BreadcrumbList` | inner pages | `src/lib/seo.ts` |
| `FAQPage` | FAQ | `src/lib/seo.ts` |
| `HowTo` | how-it-works | page file |
| `ItemList` | fleet page | page file |
| `Article` (guides) / `BlogPosting` (blog) | posts, not in admin preview | `src/components/post-views.tsx` |

**Deliberately absent:**
- `Review` and `AggregateRating`: only once genuine, permitted reviews exist. Self-serving review markup is against Google's rules anyway.
- Opening hours: not supplied by the owner.

**To do at launch:** run Google's Rich Results Test on the live URLs.

### 2.7 XML sitemap
- `src/app/sitemap.ts` lists:
  - static pages (home, fleet, San Diego, how-it-works, FAQ, about, contact, policies, terms, privacy);
  - active RVs;
  - published guides and posts;
  - the index pages for guides, blog and reviews, only once they have content.
- Only `robots.txt` references it, and only in live mode.

### 2.8 Page metadata
- Every public page under `src/app/(site)` exports metadata (verified: no page is missing it).
- `pageMeta()` produces the title, description, canonical URL, Open Graph (1200×630 default image) and a Twitter large card.
- Admin can edit per-RV and per-post SEO title and description.
- **Not possible yet:** overriding metadata for fixed pages (home, FAQ, etc.) without a code change. That needs the SEO management UI (P1).

### 2.9 Search engine accessibility
- Semantic HTML with one `h1` per page (CMS content can't inject an `h1`; this is unit-tested).
- Alt text on images, accessible calendar labels, Lighthouse Accessibility 100.
- No content hidden behind logins or scripts.
- Mobile-friendly down to 320 px.
- The offline service worker never serves stale availability.

### 2.10 AI search discoverability
**Implemented:**
- Plain factual pages that AI assistants can quote: specs table, FAQ, policies, how it works.
- Consistent business facts and schema markup.
- Server-rendered pages.
- **Analytics** classify visits from ChatGPT, Perplexity, Gemini, Copilot and Claude as "AI assistant" (unit-tested), so the owner can see whether this channel matters.

**Not implemented:**
- `llms.txt`: an informal proposal, not used by Google, and adoption by AI crawlers is unproven. Low priority (P5).
- No AI-crawler-specific robots rules. All crawlers are treated the same, which is the owner's choice to make (see the owner checklist).

**Honest note:** Bing's index feeds several AI assistants, so setting up Bing Webmaster Tools is the most practical "AI search" step.

### 2.11 Travel content infrastructure
**Implemented:**
- CMS (Admin → Website) for guides, blog posts and FAQs, with draft → publish, a preview and a "reviewed / fact-checked" note.
- XSS-safe Markdown.
- Article markup on published posts.
- Testimonials can't be published unless permission is recorded (a database constraint).

**Content state:**
- Two **draft** guides, unpublished. They need owner fact-checking.
- `docs/CONTENT-ROADMAP.md` proposes about 12 topics, at one useful, verified guide every 2–4 weeks. Not mass-produced.

### 2.12 Conversion tracking
**Implemented:**
- First-party, **cookieless** analytics:
  - visitor ID: a daily-rotating hash, with no IP stored;
  - bots filtered;
  - 25-month retention.
- No cookie banner is needed for it, and nothing is sent to Google or Meta.
- Source classification: organic search, AI assistant, social, email, referral, UTM campaign, direct.
- **Booking funnel** in Admin → Analytics: visitors → viewed an RV → **got a price quote** → sent a request → started checkout → paid. Also confirmed bookings, conversion % and abandoned quotes.

**Bug found and fixed during this review:**
- The server accepted a `quote_started` event, but the booking widget never sent it. The funnel's quote step was therefore always 0, and "abandoned quotes" was meaningless.
- Fixed in `src/components/booking-widget.tsx`: one event per quoted date range, plus `request_started` on "Request to book".
- Covered by a new E2E test. Events were confirmed arriving in the database.

**Not implemented:**
- No Google Analytics or Google Ads conversion tags. Ads are prohibited, and GA would need cookie consent.
- Search Console data is not imported into the dashboard; the owner views it in Search Console.

---

## 3. What's missing, and why it matters

| # | Missing | Impact |
|---|---------|--------|
| M1 | **SEO management UI** (table `seo_overrides` exists, unused) | The owner can't change the title or description of fixed pages, or `noindex` a page, without a developer |
| M2 | **Redirect manager** (table `redirects` exists, **nothing reads it**) | If a page URL ever changes (e.g. the RV slug), old links and search results would hit a 404 and lose their ranking value |
| M3 | Owner-approved business description and service-area list | The current wording is a placeholder in structured data |
| M4 | IndexNow ping on publish | Slower discovery of new pages by Bing and Yandex. Minor |
| M5 | Accurate `lastModified` for static pages | Cosmetic |
| M6 | `llms.txt` | Optional; unproven benefit |
| 👤 | Search Console, Bing Webmaster Tools, Google Business Profile, Apple Business Connect, Yelp | Owner accounts. Free. Can't be done by the website |

---

## 4. Prioritised completion plan
Effort is approximate development time. None of it requires purchases.

| Priority | Item | What gets built | Effort | When |
|:-:|------|-----------------|:-:|------|
| **P1** | Redirect manager (M2) | Middleware reads `redirects` (cached), sends a 301/308. Admin screen to add, edit and delete with loop and self-redirect checks. **Automatic redirect when an RV or post slug changes.** Tests | ~1 day | **Before launch** (cheap insurance against lost links) |
| **P1** | SEO management UI (M1) | Admin → Website → SEO: list of public pages with current title and description, override fields with length guidance and a search-result preview, a `noindex` toggle. `pageMeta()` merges overrides. Tests | ~1 day | Before launch |
| **P2** | Owner-editable business description and service area (M3) | Move the hardcoded description into Settings; show service-area choices in the owner checklist | ~2 hours | Before launch, once the owner answers |
| **P3** | Launch-day SEO steps 👤 | Search Console + sitemap, Bing (import), Business Profile, Rich Results Test (checklist in SEO.md) | Owner ~2 hours | Launch day |
| **P4** | IndexNow (M4) | Key file + ping on publish/update | ~2 hours | First month |
| **P4** | Sitemap dates (M5) | Use content update times | ~1 hour | First month |
| **P5** | `llms.txt` (M6) | A short factual summary file, generated from settings | ~1 hour | Optional |
| Ongoing | Content and reviews | One verified guide every 2–4 weeks; ask real guests for Google reviews (no incentives) | Owner time | After launch |

**Recommendation:** P1 and P2 are about 2.5 days of work combined and should be done before going live. Everything else can follow.
