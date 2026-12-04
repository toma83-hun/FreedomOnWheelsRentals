# Organic search, local SEO and AI-search visibility

No rankings are promised. Everything here is organic: **no paid ads, no paid tools, no fake reviews, no fake locations, no mass AI content.**

## What is built
| Area | Implementation |
|------|----------------|
| Indexing control | `SITE_MODE=preview`: robots.txt `Disallow: /` and `noindex` on every page. `live`: crawl allowed; private paths (`/admin`, `/account`, `/api`, `/book`, `/pay`, auth) disallowed and `noindex`. |
| Sitemap | `/sitemap.xml`, generated per request. Lists only pages that have content (guides, blog and reviews appear only once something is published). |
| Metadata | Unique title and description per page, canonical URLs, Open Graph and Twitter cards, default OG image. Per-RV and per-post SEO fields are editable in Admin. |
| Structured data (JSON-LD) | `AutoRental` / `LocalBusiness` (service-area business, no street address), `Vehicle` with specs, `Offer` **only after the owner confirms pricing**, `BreadcrumbList`, `FAQPage`, `HowTo` (how-it-works), `Article` / `BlogPosting` for guides and posts. No `Review` / `AggregateRating` markup until genuine, permitted reviews exist. |
| Local landing page | `/rv-rentals-san-diego`: one honest page for the real service area (San Marcos pickup, North County, San Diego County). **No doorway pages** for cities the business doesn't serve. |
| Performance | Lighthouse (mobile, local server): Performance 92–95, Accessibility 100, Best Practices 100, SEO 100 in live mode (66 in preview only because of the intentional `noindex`). CLS 0. |
| AI-search readiness | Clear factual pages (specs table, FAQ, how-it-works, policies), consistent business facts (name, area, contact) across pages, schema markup, crawlable HTML (server-rendered). Analytics classify visits from ChatGPT, Perplexity, Gemini, Copilot and Claude as `ai_assistant`. |
| Content tools | Owner CMS for guides, blog and FAQs with draft → publish, preview, and a "reviewed" note field for fact-checking. |

## Not built (deliberately or pending)
- Per-URL SEO override editor and redirect manager: database tables exist, **admin UI not built**. Use per-RV and per-post fields meanwhile.
- `llms.txt`: optional and not an established standard; can be added later if useful.
- Google Business Profile, Search Console and Bing: **owner must create and verify** (free). The verification meta tags are supported via env vars.

## Organic marketing launch checklist
**Before launch**
- [ ] Owner verifies all RV facts and uploads owned photos (B1–B6 in OWNER-INPUTS)
- [ ] Final pricing and policies approved; the agreement is approved by an attorney
- [ ] Business phone and email added; NAP (name, area, phone) identical everywhere
- [ ] Domain chosen; `APP_URL` set; HTTPS working

**Launch day**
- [ ] `SITE_MODE=live`; confirm robots.txt allows crawling and pages lack `noindex`
- [ ] Google Search Console: verify, submit `/sitemap.xml`, request indexing of home and RV pages
- [ ] Bing Webmaster Tools: verify (can import from GSC), submit sitemap (Bing also feeds Copilot and several AI assistants)
- [ ] Google Business Profile as a **service-area business** (hide the home address), category "RV rental agency", website link, real photos, hours
- [ ] Validate structured data with Google's Rich Results Test

**First 90 days**
- [ ] Ask every direct guest for a Google review (never offer incentives; never write reviews yourself)
- [ ] With each guest's permission, add their testimonial in Admin (the publish switch requires permission to be confirmed)
- [ ] Add a link to the direct site from your social profiles and, where marketplace rules allow, your profile bios (no booking diversion that violates platform terms)
- [ ] Publish one useful, fact-checked guide every 2–4 weeks (see CONTENT-ROADMAP.md)
- [ ] Local citations: free listings in reputable directories (Yelp, Apple Business Connect, Bing Places), all with identical NAP
- [ ] Monthly: review Search Console queries and Admin → Analytics (sources, AI-assistant visits, booking funnel)
