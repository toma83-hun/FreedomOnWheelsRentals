# Hosting comparison and recommendation

**Nothing has been purchased.** The trading server is **not** considered and must not be used: it is a different business, with different security and different risks.

**Prices:**
- Searched on 2026-12-04, from provider pages and recent reviews.
- They change often (Hetzner raised prices in mid-2026, for example).
- Excluding tax.
- **Re-check every price on the provider's own page before buying.**

**Budget:** under $20/month in total, including domain and backups.

## What this app needs from a host
- An always-on Node.js server. It is not a static site: bookings, the owner dashboard and scheduled jobs (hold expiry, reminders).
- **PostgreSQL 16 with the `btree_gist` extension.** This is what makes double-bookings impossible.
- **Private file storage** for driver's licences, insurance documents, signed agreements and photos.
- Nightly backups of the database **and** files, kept **off the server**.
- Commercial use allowed. HTTPS. A US location, since the customers are in California.

## Options compared
| | **A. One VPS + Docker Compose (recommended)** | B. Managed app platform (e.g. Render) | C. Serverless (e.g. Vercel) + hosted DB |
|---|---|---|---|
| Example | DigitalOcean 2 GB Droplet, San Francisco region; alternative: Hetzner Cloud US location | Render "Starter" web service + Basic Postgres + disk + cron job | Vercel + a hosted Postgres + object storage |
| Commercial use | ✅ Allowed | ✅ Allowed on paid services | ❌ **Vercel Hobby (free) is personal, non-commercial only**; Pro costs ~$20/user/month on its own |
| Approx. monthly cost | ~$12 server + ~$2.40 weekly server snapshots (DigitalOcean add-on, 20% of server) + $0 off-site backups on a free tier + ~$1–2 domain ≈ **$15–17** | ~$7 web + $6 smallest Postgres (256 MB RAM, too small to be comfortable) + disk + cron ≈ **$15–20+**, rising quickly with a usable database (~$19 for 1 GB) | **Over budget** for commercial use |
| Reliability | Single server: a failure means downtime until restored (~1 hour with snapshot + backups). Fine for a small rental business | Higher: the platform restarts things for you | High |
| Backups | Provider snapshots **plus** the included nightly `pg_dump` + files script, with an off-site copy | Database backups included on paid DB tiers; uploaded files need separate handling | Split across several vendors |
| File storage | Local disk (included), backed up nightly | Paid persistent disk; files tie you to one instance | Needs object storage. **Not implemented in this app yet** (local-disk driver only) |
| Security | You (or a helper) apply OS updates: automatic security updates, firewall (ports 22/80/443 only), SSH keys only. Caddy gives automatic HTTPS | Platform patches the OS | Platform patches |
| Maintenance | ~30–60 min/month: check backups, apply app updates. More if something breaks | Low | Low, but more moving parts |
| Fit with what's built | **Exact fit.** The repository already contains this stack (`docker-compose.yml`: app, Postgres, Caddy, cron/backup) and the tested backup/restore scripts | Needs adapting (cron, disk, extensions check) | Needs significant changes (file storage, cron, connection pooling) |

**Other platforms** (Railway, Fly.io, Google Cloud Run + Cloud SQL, AWS Lightsail) were not price-checked for this report. Several are viable, but none fits the existing deployment files as directly. AWS Lightsail is the closest equivalent to option A if the owner prefers Amazon.

## Recommendation: option A
**A single US-region VPS with 2 GB RAM, running the repository's Docker Compose stack**, plus a free off-site backup bucket.

```
Internet ──HTTPS──▶ Caddy (automatic Let's Encrypt certificates, security headers)
                      │
                      ▼
                    App (Next.js, non-root container)
                      │
                      ├──▶ PostgreSQL 16 (same server, not exposed to the internet)
                      └──▶ /storage (private files, same server)

Cron container ──▶ hold expiry, reminders, weekly report, nightly backup
                         │
                         └──▶ encrypted off-site copy (e.g. Backblaze B2 or Cloudflare R2 free allowance)
Provider snapshots ──▶ weekly whole-server image (fast full restore)
```

**Why:**
- It is the cheapest option that allows commercial use and stays under budget with headroom: **about $15–17/month**.
- It is exactly the setup that was built and tested: Docker image, end-to-end tests against the container, backup → restore round-trip.
- There are two independent backup layers: provider snapshots, and the app's own off-site database and file backups.

**Provider choice:**
- **DigitalOcean** (San Francisco region) is the safer default: simple dashboard, US data centre close to customers, one-click snapshots. About $12 + $2.40/month (unverified against DigitalOcean's own page; confirm before buying).
- **Hetzner** can be cheaper, but its cheapest plans are in Europe. That adds latency for California visitors, and some plans were unavailable to order in late 2026. Its US locations cost more.

**Honest trade-offs:**
1. **One server is a single point of failure.** If it dies, the site is down until it is restored from snapshot or backup. The restore script is tested, but the owner should do one practice restore before launch.
2. **Someone must look after it.** Turn on automatic security updates and check monthly that backups exist. If no one can do that, option B costs a little more but needs less care.
3. **2 GB of RAM is enough to run** the app and database at this traffic. Building the Docker image on the server can run out of memory. Build it elsewhere, or add 2 GB of swap.

## Launch hardening checklist (when the owner approves deployment)
- [ ] SSH keys only, root login off, firewall allows 22/80/443 only
- [ ] Automatic security updates on
- [ ] `.env.production` created on the server only (never in Git), with strong unique secrets
- [ ] Off-site backup bucket with its own credentials; one test restore performed
- [ ] Provider snapshots enabled
- [ ] Free uptime monitor pointed at the homepage
- [ ] Staging run with Stripe **test** keys before any live keys (see DEPLOYMENT.md)

## Sources (checked 2026-12-04)
- Vercel Hobby non-commercial rule: <https://vercel.com/docs/limits/fair-use-guidelines>
- DigitalOcean backup pricing (20% weekly / 30% daily): <https://docs.digitalocean.com/products/backups/details/pricing/> · Droplets: <https://www.digitalocean.com/pricing/droplets>
- Render pricing: <https://render.com/pricing>
- Hetzner 2026 price adjustment: <https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/>
