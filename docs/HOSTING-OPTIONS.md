# Hosting options: zero-cost first (findings for owner decision)

> **Decision (2026-12-04): the owner approved Option A.** It is implemented and tested locally; see
> **CLOUD-DEPLOYMENT.md**. One change from the plan below: the custom domain uses a **free Cloudflare Worker**
> in front of Cloud Run instead of Cloud Run domain mapping, which Google labels preview and not production-ready.

**Status: findings only. Nothing has been changed in the application, and nothing has been purchased, signed up for or activated.**
This supersedes all earlier hosting budget recommendations (HOSTING.md keeps the measured 1 GB server evidence, which is still valid for option B).

**Owner priority:** minimum operating expense. The site is an experiment and may produce **zero reservations in year one**.
**Assumed usage:** two RVs, very low traffic, infrequent bookings, one administrator, manual availability, no advertising.

**About the prices:**
- They come from web searches on 2026-12-04.
- Most provider pages could not be opened directly from this environment, so several figures rest on search summaries. They are marked **(verify)**. Free tiers change without much notice (see the Oracle example below).
- Every figure must be confirmed on the provider's own page at sign-up.
- Domain registration and Stripe's per-transaction fees are excluded, as instructed.

---

## Summary
| | **A. Free infrastructure** | **B. Cheapest reliable commercial** | **C. Upgrade path (once revenue is meaningful)** |
|---|---|---|---|
| What | Google Cloud Run (app) + Neon (Postgres) + Cloudflare R2 (files) + Resend (email) + GitHub Actions (backups) | One small VPS running the existing, already-measured Docker stack | B with paid backups, then a larger server or managed database only when metrics demand it |
| Monthly | **$0** | **$4.54–5.00** | ~$6–18, step by step |
| Year 1 total (incl. ~$10.44 .com domain) | **≈ $10.44** | **≈ $64.92–70.44** | Only after revenue |
| Code changes | Moderate: about 2–4 days of work, behind a setting so B still works | **None** | None to minor |
| Main risk | Free tiers carry no guarantee; more vendors and accounts; a card on file at Google and Cloudflare | About $60/year paid even with zero bookings | — |

**My recommendation:**
- **Choose A**, because zero recurring cost is your stated absolute priority and the application suits it with moderate, contained changes.
- Build A so that **switching to B is a configuration change, not a rewrite**. Then any free-tier problem costs at most a day of migration, not a rebuild.
- If you would rather not depend on four free services, B costs about $55–60/year more and needs **no code changes**.

**Not recommended:** Cloudflare Workers + D1. It would need a major rewrite and would weaken the double-booking protection (details below).

---

## What the application needs, and why that matters
| Need | Implication |
|---|---|
| PostgreSQL with `btree_gist` | The database-level double-booking guarantee depends on it. **Neon supports it.** Cloudflare D1 is SQLite, which cannot express this constraint |
| Node.js native modules (argon2 password hashing, sharp image processing) | Need a real Node runtime or container. Cloudflare Workers' free plan allows **10 ms CPU per request**, while hashing a password alone takes longer than that |
| Private file storage (licences, insurance, signed agreements) | Must be private, encrypted at rest and served only after an access check. Today all file access goes through **3 functions** in `src/lib/storage.ts`, so an object-storage driver is a contained change |
| Scheduled jobs (hold expiry, reminders, reports, cleanup) | Already plain authenticated HTTP endpoints (`/api/cron/*`), so any external scheduler can call them |
| Statelessness | Already true: sessions and rate limits live in Postgres, with no in-process timers. That is what serverless containers require |
| Cold start (scale-to-zero platforms) | **Measured: about 1.0 s** from container start to the first homepage (3 runs, 1 CPU / 512 MB). Real platforms add their own start-up time; expect roughly 2–5 s for the first visitor after an idle period **(estimate)** |

## Providers investigated
| Provider / service | Free allowance found | Fit | Notes |
|---|---|---|---|
| **Google Cloud Run** | Always-free: 2M requests/month; request-based billing: 180,000 vCPU-seconds and 360,000 GiB-seconds per month | ✅ Runs the existing Docker image unchanged | **Requires a billing account (card).** Plain budgets only send alerts; newer "spend cap" budgets can pause a service, but not persistent resources. Set max instances = 1 |
| **Neon** (Postgres) | 100 CU-hours per project per month; 1 GB storage per project (some older pages say 0.5 GB, verify); scales to zero after 5 min idle; 6-hour restore window | ✅ `btree_gist` supported | When the monthly compute is used up, the database **suspends until next month. Data is kept and nothing is charged, but the site is down.** No card needed (verify). Paid "Launch" is usage-based (about $0.106/CU-hour, $0.35/GB-month, no minimum) |
| **Cloudflare R2** (files) | 10 GB-month storage; 1M write and 10M read operations per month; **no egress fees** | ✅ | Beyond free: $0.015/GB-month. Likely needs a payment method on file to enable (verify) |
| **Cloudflare DNS / proxy** | Free plan | ✅ | DDoS protection and caching in front of any option |
| **Cloudflare Registrar** | At cost, no markup: .com ≈ **$10.44/year** (verify at purchase) | ✅ | The only expense in option A |
| **Cloudflare Workers / Pages** | 100,000 requests/day; **10 ms CPU per request**; 3 MiB compressed app size (Free) | ❌ for this app | Password hashing, PDF generation and image processing exceed 10 ms. The Next.js bundle likely exceeds 3 MiB. sharp cannot run. Workers Paid is $5/month, which is no cheaper than a VPS |
| **Cloudflare D1** | 5 GB; 5M rows read and 100k rows written per day; 500 MB per database | ❌ | SQLite: no exclusion constraint, so double-booking protection would have to be rebuilt in application code (weaker). Queries fail when daily limits are hit (enforced from 2026-09-01) |
| **Cloudflare Email Service** | Free plan: sends only to **your own verified addresses** | ❌ for customer email | Customer emails need Workers Paid |
| **Supabase** | 500 MB database, 1 GB files, 5 GB egress | ⚠️ | **Pauses after a week of low activity. No backups on Free.** Pro costs $25/month. Neon fits better |
| **Oracle Cloud Always Free** | Ampere A1 (ARM): **cut in 2026 from 4 OCPU / 24 GB to 2 OCPU / 12 GB**, enforced from 2026-08-18 (news reports; Oracle's page not readable here). Two small AMD VMs (1 GB each) | ⚠️ Fallback only | Would run the existing stack with **no code changes**. But **idle instances are reclaimed**: 95th-percentile CPU under 20% for 7 days, which describes exactly this low-traffic site. Upgrading to Pay-As-You-Go reportedly avoids reclamation, but it means a card on file and possible charges. The 2026 cut shows terms change unilaterally |
| **Render** | Free web service sleeps after 15 min (about 1 min to wake) | ❌ | **Free Postgres is deleted 30 days after creation** |
| **Vercel Hobby** | — | ❌ | **Non-commercial use only** |
| **GitHub Free** | Unlimited private repositories; 2,000 Actions minutes/month | ✅ | Code hosting, tests and nightly backups. Scheduled workflows are auto-disabled after 60 days of inactivity in *public* repos; private repos are not documented as affected (verify) |
| **Resend** (email) | 3,000 emails/month, **100/day** (received mail counts too) | ✅ | A booking generates about 5–10 emails. Two RVs stay far below the limit |
| Brevo / Mailjet / SMTP2GO | 300/day / 6,000 per month (200/day) / 1,000 per month (200/day) | ✅ alternatives | Brevo's free plan adds a "Sent with Brevo" badge |
| **Analytics** | Built in (cookieless, already in the app). Optional: Cloudflare Web Analytics, Google Search Console (free) | ✅ | No change needed |
| **Entry-level VPS** | IONOS ~$2 (1 GB / 10 GB; renewal price unknown, 2026 price adjustment announced) · **OVHcloud VPS-1 ~$4.54 (2 vCore / 4 GB / 40 GB, daily backup listed; specs conflict between pages, verify)** · Vultr / Linode $5 (1 GB / 25 GB) · DigitalOcean $6 | ✅ Option B | The 1 GB stack is already measured (HOSTING.md) |

---

## Option A: Completely free recurring infrastructure
**Architecture:**
```
Visitor ─HTTPS─▶ Cloudflare (free DNS/proxy) ─▶ Google Cloud Run (existing app image, scale to zero, max 1 instance)
                                                   ├─▶ Neon Postgres (free, same US-West area)
                                                   ├─▶ Cloudflare R2: private bucket (documents), public bucket (photos)
                                                   └─▶ Resend (email), Stripe (unchanged), Web Push (unchanged)
GitHub Actions (free): hourly/daily calls to /api/cron/*, nightly pg_dump + files copy ──▶ second free store (Backblaze B2, 10 GB)
```

**Exact costs:**
- **$0/month**, $0/year for infrastructure within the free allowances.
- Domain ≈ **$10.44/year** (.com at cost, subject to approval).
- **Year 1 total ≈ $10.44.**

**Required changes** (about 2–4 days, plus tests; all behind settings so the VPS setup keeps working):
1. **Object storage driver** (S3-compatible, for R2) implementing the existing `putFile` / `getFile` / `deleteFile`, selected by `STORAGE_DRIVER`. Private documents stay behind the app's access check.
2. **Schedules moved out of the cron container:**
   - Combine the jobs into one hourly expiry call (holds last 48 h, so hourly is ample) and one daily call (reminders, cleanup and, on Mondays, the weekly report).
   - Run them from GitHub Actions or Cloud Scheduler.
   - Hourly rather than every 15 minutes keeps the database within its free compute (estimate: about 15–25 of 100 CU-hours per month).
3. **Backups as a nightly GitHub Actions workflow:**
   - `pg_dump` of Neon plus a copy of the R2 files, stored at a *second* free provider (independence from Cloudflare);
   - 14-day rotation;
   - the existing restore script and restore test reused.
4. **Migrations and first-time seeding** run as one-off jobs (GitHub Actions or a one-off Cloud Run job).
5. **Deployment:**
   - Cloud Run in a region that supports custom domain mapping (e.g. us-west1, verify);
   - `max-instances=1` (protects the database and caps cost);
   - secrets as Cloud Run secrets or environment variables;
   - an Artifact Registry cleanup policy so old images stay under the 0.5 GB free allowance.
6. **Tests:** the full suite runs against the object-storage driver (with a local S3-compatible emulator), plus an end-to-end run on the deployed preview.

**Functional limitations:**
- The first visitor after an idle period waits about 2–5 s (estimate; app start measured at about 1 s).
- Scheduled jobs run hourly, not every 15 minutes.
- Email is capped at 100/day.
- If Neon's monthly compute were ever used up, the site would be **down until the next month** (not charged). At this usage that is unlikely, and it is monitored.
- All current features keep working, including bookings, payments, agreements, PDFs, uploads, the owner dashboard, analytics and offline pages.

**Security considerations:**
- **More accounts to protect:** Google, Neon, Cloudflare, Resend and GitHub. MFA is required on every one.
- **Privacy policy:** it must list these processors. All can be placed in US regions.
- **Documents:** driver's licences and insurance documents sit in a **private** R2 bucket (encrypted at rest by the provider) and are served only through the app after authorization, as today.
- **Database:** connections use TLS.
- **No change to payment security:** Stripe-hosted checkout, no card data on our side, and both safety interlocks stay in place.
- **Credentials:** API keys live in each platform's secret settings, never in Git.

**Reliability considerations:**
- Free tiers carry **no service guarantee** and can change. Oracle halved its free compute in 2026 with little public notice.
- **Booking integrity is unchanged:** Neon is real PostgreSQL with the same exclusion constraint.
- **Webhooks:** Stripe retries webhooks for days, so a cold start cannot lose a payment confirmation.
- **Scheduled jobs:** GitHub's timing can be delayed by minutes, which is harmless for 48-hour holds.
- **Exit plan:** the VPS path stays one configuration away.

**Backup strategy:**
- Neon's 6-hour restore window covers recent mistakes.
- Nightly `pg_dump` and file copies go to Backblaze B2 (free 10 GB, a different company from Cloudflare), kept for 14 days.
- A quarterly restore drill.

**Commercial-use eligibility:**
- Google's free tier is stated as available to all customers.
- No commercial-use restriction was found for Neon, Cloudflare (free plan and R2) or Resend free. **Confirm in each provider's terms at sign-up.**
- Vercel Hobby is excluded because it is non-commercial.

**Potential hidden costs** (and how they're prevented):
- **Google billing is uncapped by default.**
  - Cloud Run is set to max 1 instance.
  - A spend-cap budget is added.
  - Alerts go to the owner.
  - **No load balancer:** a Google load balancer costs roughly $18+/month (verify), so the custom domain uses a free Cloudflare Worker in front (implemented; domain mapping is preview-only).
- **Old container images over 0.5 GB:** a cleanup policy deletes them.
- **R2 beyond 10 GB or the operation limits:** not expected. Photos are about 1 MB each.
- **Resend over 100 emails/day:** sends fail; nothing is charged.
- **Domain renewal:** the price may rise with registry changes.
- **Bots and abuse:** Cloudflare proxying and the app's existing rate limits.

**Upgrade options:**
- Neon Launch (usage-based, cents to a few dollars a month at this size).
- Raise Cloud Run's max instances.
- Resend Pro ($20/month), only if email volume ever requires it.
- Or move to option B or C with a configuration change.

---

## Option B: Lowest-cost reliable commercial infrastructure
**Architecture:** unchanged. One VPS runs the existing Docker Compose stack (app, PostgreSQL, Caddy HTTPS, cron/backups), already load-tested on a 1 vCPU / 1 GB budget: peak 264 MiB, 0 errors (HOSTING.md). Cloudflare free DNS and proxy sit in front.

**Exact costs:**
- **OVHcloud VPS-1: ~$4.54/month = $54.48/year**, if the listed 2 vCore / 4 GB / 40 GB with daily backup is confirmed at checkout. The source pages conflict, so verify.
- **Or Vultr / Linode 1 GB: $5.00/month = $60.00/year.**
- Off-site backups: $0 (R2 or B2 free tier).
- With the domain: **≈ $64.92–70.44 in year 1.**
- IONOS at about $2/month is cheaper, but its renewal price is unknown, a 2026 price adjustment is announced and the disk is only 10 GB. Consider it only if the long-term price is confirmed.

**Required changes:** none. Ship the images with `scripts/ship-images.sh`.

**Functional limitations:**
- None versus today.
- One server is a single point of failure: if it fails, the site is down until it is restored. The restore is tested and takes about 1 hour.

**Security considerations:**
- The owner or a helper applies OS security updates (automatic updates on).
- SSH keys only; firewall allows 22/80/443 only.
- Fewer vendors than option A, and all data on one server you control.

**Reliability considerations:**
- An established provider and a measured workload.
- No free-tier policy risk.
- No cold starts.

**Backup strategy:** already built and tested:
- nightly `pg_dump` plus a files archive;
- 14-day rotation;
- an off-site rclone copy to R2 or B2 (free), restore-tested.
- Optional provider snapshots (OVH lists daily backups as included; at Vultr or Linode they are a paid add-on, roughly $1/month, verify).

**Commercial-use eligibility:** yes. Paid VPS plans are commercial services.

**Potential hidden costs:**
- Paid snapshot add-ons.
- Introductory prices that rise at renewal (check before choosing IONOS).
- Bandwidth overage (not realistic at this traffic).
- Sales tax.
- No surprise usage billing: the price is flat.

**Upgrade options:** resize to 2 GB (about $10–12/month) in minutes if ever needed. Measurements show no need today.

---

## Option C: Recommended upgrade path once the website generates meaningful revenue
Upgrade only on evidence, one step at a time. Suggested triggers:

| Trigger (measured, not hypothetical) | Step | Approx. cost |
|---|---|---|
| First real paid bookings arrive | If on A: consider moving to B for a flat price and no free-tier risk. On B: add provider snapshots | +$0–1/month (verify) |
| A free-tier limit approached (Neon compute above 70%, emails near 100/day, R2 near 10 GB) | Pay for just that service: Neon Launch, Resend Pro, R2 at $0.015/GB | cents to $20/month |
| Server memory consistently near its limit or CPU above 70% (monthly `docker stats` check) | Resize the VPS to 2 GB | about $10–12/month |
| The owner wants less server maintenance | Managed database (Neon Launch usage-based, or a managed Postgres at about $15/month) with the app on the VPS or Cloud Run | +$1–15/month |
| Paid uptime alerts or support wanted | Optional; free monitors suffice for now | $0–10/month |

**Security, backups and commercial terms:** these stay as in A or B. Each upgrade keeps the same safety interlocks, and live payments still need separate owner approval.

---

## Zero-reservation exposure (first year)
| | Infrastructure | Domain | **Total if no bookings at all** |
|---|---|---|---|
| A | $0 | ≈ $10.44 | **≈ $10.44** |
| B | $54.48–60.00 | ≈ $10.44 | **≈ $64.92–70.44** |

Stripe charges per transaction only, so with zero bookings Stripe costs $0 (verify its current US fees before going live).

## Decisions needed from the owner
1. **Choose A or B.** My recommendation is A, with B kept one configuration change away.
2. **If A: approve the 2–4 days of changes listed above.** No work starts without approval.
3. **Approve domain registration (≈ $10.44/year) when ready.** Nothing is bought until you say so.
4. Accept that A requires a payment card on file at Google (and probably Cloudflare R2), with spend caps and alerts configured, even though the expected charge is $0.

## Sources (searched 2026-12-04)
- Cloudflare Workers limits/pricing: <https://developers.cloudflare.com/workers/platform/limits/> · <https://developers.cloudflare.com/workers/platform/pricing/>
- Cloudflare R2 pricing: <https://developers.cloudflare.com/r2/pricing/>
- Cloudflare D1 pricing/limits: <https://developers.cloudflare.com/d1/platform/pricing/> · <https://developers.cloudflare.com/d1/platform/limits/> · <https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/>
- Cloudflare Email Service pricing: <https://developers.cloudflare.com/email-service/platform/pricing/>
- Cloudflare Registrar: <https://www.cloudflare.com/application-services/products/registrar/buy-com-domains> · <https://www.whtop.com/plans/cloudflare.com/135912>
- OpenNext on Workers (size limits): <https://opennext.js.org/cloudflare> · <https://blog.cloudflare.com/deploying-nextjs-apps-to-cloudflare-workers-with-the-opennext-adapter/>
- Neon plans/pricing: <https://neon.com/docs/introduction/plans> · <https://neon.com/faqs/free-plan-limits-and-quotas> · <https://neon.com/pricing> · btree_gist: <https://neon.com/docs/extensions/btree_gist>
- Supabase: <https://supabase.com/pricing> · <https://supabase.com/docs/guides/platform/free-project-pausing>
- Oracle Always Free: <https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm> · 2026 cut: <https://www.infoq.com/news/2026/07/oracle-cloud-free-tier-limits/> · <https://terminalbytes.com/oracle-cloud-free-tier-changes-2026/>
- Google Cloud Run pricing: <https://cloud.google.com/run/pricing> · free features: <https://docs.cloud.google.com/free/docs/free-cloud-features> · spend caps: <https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps>
- Render free tier: <https://render.com/docs/free>
- Vercel Hobby non-commercial: <https://vercel.com/docs/limits/fair-use-guidelines>
- GitHub pricing: <https://github.com/pricing> · scheduled workflow disabling: <https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows>
- Resend quotas: <https://resend.com/docs/knowledge-base/account-quotas-and-limits> · Brevo: <https://help.brevo.com/hc/en-us/articles/208580669> · SMTP2GO: <https://www.smtp2go.com/pricing> · Mailjet: <https://www.g2.com/products/mailjet/pricing>
- VPS: OVHcloud <https://us.ovhcloud.com/vps/> · IONOS <https://www.ionos.com/vps-hosting> · <https://www.ionos.com/help/2026/vps-information-on-the-2026-price-adjustment/> · Vultr/Linode/DigitalOcean (see HOSTING.md)
