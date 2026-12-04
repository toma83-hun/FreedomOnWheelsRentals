# Hosting: smallest suitable server (measured)

> **Superseded budget (2026-12-04):** the owner now targets zero recurring infrastructure cost. See **HOSTING-OPTIONS.md** for options A (free), B (cheapest VPS) and C (upgrade path). The measurements below remain valid and are the evidence for option B.

**Nothing has been purchased or activated.** The trading server is not considered and must not be used.

This replaces the earlier $15–20/month recommendation. The owner asked for the smallest commercially suitable server, about **1 vCPU / 1 GB RAM / 25 GB SSD for $5–6/month**, with measured evidence.

## Verdict
**1 GB RAM is enough.** On a 1 GB / 1 vCPU budget, the whole stack (app, PostgreSQL, HTTPS proxy, cron/backups):
- peaked at **264 MiB**, with **zero errors, no out-of-memory kills and no restarts**;
- ran every required function under load: concurrent bookings, payment webhooks, agreement PDF generation, admin work, photo uploads and backups.

**No upgrade is recommended.** The next size up (2 GB, about $12/month) is not needed on this evidence. It is listed at the end only as the fallback if real-world monitoring ever shows otherwise.

## Recommendation
| | |
|---|---|
| **Server** | **DigitalOcean Basic Droplet, 1 vCPU / 1 GB / 25 GB SSD / 1 TB transfer, San Francisco region: $6/month** |
| Equal alternatives | Vultr Regular Performance 1 GB ($5, Los Angeles or Silicon Valley) · Akamai/Linode Nanode 1 GB ($5, Fremont or Los Angeles) |
| Server backups (optional) | DigitalOcean weekly backups: +20% = **$1.20/month** |
| Off-site backups | Cloudflare R2 or Backblaze B2 free allowance (10 GB). The app's backups use about **3–4 MB/day** today: **$0** |
| Total | **$6.00–7.20/month** (or $5–6 with Vultr or Linode) plus the domain |

**Why DigitalOcean at $6 rather than $5 elsewhere:**
- simplest dashboard for a non-specialist owner;
- California region;
- per-second billing;
- one-click weekly backups.

Vultr or Linode at $5 are technically equivalent for this app. Saving $12/year is a reasonable choice if the owner prefers. **Re-check every price on the provider's page before buying.**

## Providers evaluated (prices checked 2026-12-04, before tax, to re-verify)
| Provider | 1 GB plan | US West location | Notes |
|---|---|---|---|
| **DigitalOcean** | **$6/mo**: 1 vCPU, 1 GB, 25 GB SSD, 1 TB | San Francisco | Weekly backups +20%, daily +30%. Transfer overage $0.01/GiB |
| **Vultr** | **$5/mo**: 1 vCPU, 1 GB, 25 GB SSD, 1 TB | Los Angeles, Silicon Valley | Equivalent to DigitalOcean for this app |
| **Akamai (Linode)** | **$5/mo** Nanode: 1 vCPU, 1 GB, 25 GB, 1 TB | Fremont, Los Angeles | Equivalent |
| Hetzner | Cheapest cloud plans (CX line) are **EU only** and were reported unavailable to order. US plans start around **€17/month** after the 2026 price increase | Hillsboro, OR (US plans) | **Not cheaper for a US business.** The EU plans add latency for California customers. Hetzner also screens new customers. Not recommended here |
| AWS Lightsail | **$5 buys only 512 MB.** 1 GB is the next tier (about $7, not confirmed) | Oregon | 512 MB is below what was measured as safe (see below). Viable at the 1 GB tier, but no cheaper |

Excluded: Vercel's free tier is non-commercial only, and managed app platforms with a managed database cost more than $15/month (previous report).

## How it was measured
The real production stack was run under a hard limit that emulates a 1 GB / 1 vCPU server:
- **Images:** the production Docker images, built off-server.
- **Configuration:** the production `docker-compose.yml`, HTTPS through Caddy, Postgres with production durability settings.
- **Memory limit:** all containers were placed in one Linux cgroup capped at **700 MiB, with no swap**. That is what a 1 GB server leaves for containers:
  - about 960 MiB visible to the OS;
  - minus about 140 MiB for Docker itself (measured);
  - minus about 120 MiB for the OS (an estimate).
- **CPU limit:** capped at **1 CPU**.
- **Load generator:** run outside that budget and reached the site over HTTPS, the way real visitors would.
- **Bookings and accounts:** real flows (a booking-request form, owner approval, payment, agreement signing and PDF download), with test accounts and test data only.
- **Payment webhooks:** sent with valid signatures, using a throwaway test secret.
- **Sampling:** memory (RSS) and CPU recorded every second, per container.

### Results: optimized stack (final run, 1,015 one-second samples)
| Scenario | What ran | Peak memory, whole stack | CPU | Result |
|---|---|---|---|---|
| Idle, freshly started | nothing | **90–105 MiB** | ~1% | — |
| Realistic busy period | 8 simultaneous visitors browsing, quoting and checking availability for 150 s (4.2 requests/s); during it: 24 booking requests, 2 full booking lifecycles with **agreement PDF download**, 209 webhook events, 1 backup | **180 MiB** | 24% average | 0 errors · p95 page 241 ms |
| Booking race, same dates | 12 customers submit the same RV and dates at once | 166 MiB | — | **Exactly 1 booking created**. The other 11 saw "those dates were just taken" within 2.2 s |
| Booking burst, different dates | 12 customers at once | 177 MiB | — | 12/12 confirmed in under 3.4 s |
| Payment webhooks | 209 events at 5 concurrent: 13 real settlements, 26 duplicates, 150 unrelated event types, 20 forged signatures | 180 MiB | — | 13/13 bookings confirmed exactly once. Duplicates ignored. Forged requests rejected (400). p95 100 ms |
| Owner uploads 3 × 12-megapixel phone photos | resize, strip location data (EXIF), make 3 responsive sizes | **264 MiB** (stack peak) | ~10.7 s for 3 photos | OK |
| 120 photo requests at once (srcset burst) | pre-generated sizes | 256 MiB | — | 120/120 OK, 31 MB served in 0.9 s |
| Stress, far beyond expected traffic | 25 visitors with **no pause between clicks** for 60 s | 252 MiB | 96–100% (saturated) | **3,420 requests, 0 errors**, 57 requests/s, p95 page 668 ms |
| 10-minute soak | 8 visitors (2,583 requests) | 256 MiB, **flat** (app 194 → 195 MiB) | 9% | 0 errors, no memory growth |
| Nightly backup + off-site copy | pg_dump + files archive + rclone | +24 MiB (cron container) | <1 s today | Copy restored into an empty database: **row counts identical** |
| After all tests | idle | 206 MiB | 0% | Node keeps freed memory reserved; it is reused, not leaked |

**Headroom:** the worst observed peak (264 MiB) uses **38% of the 700 MiB container budget**. On top of that, PostgreSQL and the OS can use the remaining memory as file cache. Even if the OS overhead estimate is off by 200 MiB, the stack still fits.

**CPU:** realistic traffic used about a quarter of one vCPU. The CPU saturates only in the stress test, at about 13× realistic traffic, and even then every request succeeded, just more slowly (p95 under 0.7 s). Two RVs will not generate that traffic.

### Before vs after optimization (same method)
| | Before | After |
|---|---|---|
| Realistic busy period, peak | 359 MiB | **180–201 MiB** |
| Stress (25 visitors, no pause), peak | 547 MiB | **252–395 MiB** |
| 24 first-time photo resizes at once | **Out of memory: the app was killed (22 failed requests, site down until restart)** | Not possible any more: sizes are made once at upload; endpoint removed |
| Photo upload, peak (app) | 272 MiB | 181–211 MiB |
| Production image (`/app`) | included old backups, docs, tests | **78 MB** of app files (image 434 MB total, down from 573 MB) |

## What was optimized
- **Images (the real 1 GB risk):** Next.js's built-in on-demand image resizer was replaced with sizes generated once when the owner uploads a photo (480/960/1600/2000 px). This removed both the out-of-memory crash above and a way for anyone on the internet to exhaust the server's memory. sharp runs single-threaded with its cache off.
- **App process:** Node heap capped at 192 MB (`APP_HEAP_MB`); `MALLOC_ARENA_MAX=2` (photo-upload peak −33%); container limit 400 MB.
- **Database:** PostgreSQL tuned for a small server (32 MB shared buffers, 25 connections max, no parallel workers, JIT off), container limit 160 MB. **Durability is unchanged:** fsync and synchronous commit stay on, so a confirmed booking survives a crash.
- **Connection pool:** 5 connections, with a 10 s timeout so requests can't hang forever. Cutting the pool exposed a real bug: one booking path could deadlock the pool under concurrent requests. It is fixed, and a guard now makes the test suite fail if the pattern ever returns (see TESTING.md).
- **Background jobs:** a tiny busybox cron. It no longer downloads anything at start-up; previously, an internet hiccup during a restart could stop hold expiry and backups. The backup archives files only when they change. rclone runs with 2 transfers and 8 MB buffers.
- **Logs:** capped at 3 × 10 MB per container, so they can't fill the disk.
- **Builds off the server:** `scripts/ship-images.sh user@server` builds on the owner's or a helper's computer and copies the images over SSH (about 240 MB compressed). No registry, no paid service, and the 1 GB server never compiles anything.

## Storage (25 GB disk)
| Item | Measured now | Expected over time |
|---|---|---|
| Ubuntu + Docker | — | ~3–4 GB (typical, not measured here) |
| Container images (app, cron, Postgres, Caddy) | **1.07 GB** (layers shared) | +~0.25 GB per kept rollback version. `docker image prune` after updates |
| Database (pgdata incl. WAL) | 65 MB (data 11 MB) | Tens of MB per year at this volume |
| Uploaded photos and documents | ~1.1 MB per 12 MP photo (all sizes) | A few hundred photos plus documents ≈ 0.5–1 GB |
| Local backups (14 days) | ~0.12 MB/day DB; files archive only on change | Worst case 14 × files size; ~1–3 GB at most |
| Logs | capped | ≤ 120 MB total |
| **Total** | **~1.3 GB + OS** | **Comfortably under 10 GB of 25 GB** |

## Honest limits of this test
1. **The environment was emulated, not a real droplet.** The memory and CPU limits were enforced by the Linux kernel, the same mechanism Docker uses. The OS overhead of a real 1 GB droplet was **estimated** (about 120 MiB), not measured. Dockerd's overhead was measured.
2. **CPU speed differs.** A $5–6 shared vCPU may be slower than the test machine's core. Realistic traffic used about 24% of one core, which leaves roughly 4× margin for a slower CPU.
3. **Swap was not tested** (the test ran with none, the stricter case). Adding a 1 GB swapfile on the real server (DEPLOYMENT.md) is a free safety net.
4. **Real email, Stripe and push calls were not made** (test mode only). These are small outbound HTTPS requests; their memory cost is negligible next to the measured peaks.
5. **Building images on the server would not fit** (a build needs about 2 GB). That is why builds happen elsewhere. Building on the server is still possible with a temporary 2 GB swapfile, slowly.
6. **Monitor after launch:** check `docker stats` monthly, or install a free uptime monitor. **Upgrade only when measured**, i.e. sustained app memory near its 400 MB limit or CPU above 70% for long periods. Resizing a droplet takes minutes.

## If 1 GB ever proves insufficient
The next cheapest suitable configuration is **2 GB / 1 vCPU / 50 GB: about $12/month** (DigitalOcean, Vultr or Linode). In `.env`, raise `APP_MEM_LIMIT=800m`, `APP_HEAP_MB=384` and `DB_POOL_MAX=10`. Nothing else changes. **This is not recommended now:** the measurements above show no need for it.

## Launch hardening checklist (when the owner approves deployment)
- [ ] SSH keys only, root login off, firewall allows 22/80/443 only
- [ ] Automatic security updates on; 1 GB swapfile
- [ ] `.env` and `.env.production` created on the server only (never in Git), with strong unique secrets
- [ ] Off-site backup bucket with its own credentials in `deploy/rclone/rclone.conf`; one test restore performed
- [ ] Optional provider backups enabled
- [ ] Free uptime monitor pointed at the homepage
- [ ] Staging run with Stripe **test** keys before any live keys (see DEPLOYMENT.md)

## Sources (checked 2026-12-04)
- DigitalOcean Droplet pricing: <https://www.digitalocean.com/pricing/droplets> · <https://docs.digitalocean.com/products/droplets/details/pricing/>
- DigitalOcean backups (weekly 20%, daily 30%): <https://docs.digitalocean.com/products/backups/details/pricing/>
- Vultr: <https://www.vultr.com/products/regular-performance-compute/>
- Akamai/Linode: <https://www.linode.com/pricing/> · <https://www.akamai.com/cloud/pricing/north-america>
- Hetzner 2026 price adjustment: <https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/> · reviews: <https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/>, <https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/>
- AWS Lightsail bundles: <https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-bundles.html> · <https://aws.amazon.com/lightsail/pricing/>
- Cloudflare R2 / Backblaze B2 free allowances: <https://upstash.com/kb/cloudflare-r2-pricing-in-2026-storage-operations-and-real-monthly-bills> · <https://upstash.com/blog/backblaze-b2-pricing-explained-2026>
- Vercel Hobby non-commercial rule: <https://vercel.com/docs/limits/fair-use-guidelines>
