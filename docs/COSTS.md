# Recurring cost estimate

> **Current plan (owner-approved 2026-12-04): Option A, $0/month infrastructure** (Cloud Run, Neon, R2, Resend, Cloudflare Worker, GitHub, Backblaze B2 free tiers), plus a domain at ≈ $10.44/year if approved. What can and cannot be capped is in **CLOUD-DEPLOYMENT.md §3**. The VPS table below remains the fallback (Option B).

## Fallback: VPS (target: $5–6/month server)

> **Superseded budget (2026-12-04):** the owner now targets zero recurring infrastructure cost. See **HOSTING-OPTIONS.md** for options A (free), B (cheapest VPS) and C (upgrade path). The measurements below remain valid and are the evidence for option B.

Prices were checked on provider pages on 2026-12-04 (see HOSTING.md) and **must be re-checked before any purchase**. Nothing has been purchased.

| Item | Typical range | Notes |
|------|---------------|-------|
| Server: 1 vCPU, 1 GB RAM, 25 GB SSD, US West | $6 / month (DigitalOcean) or $5 (Vultr, Linode) | Measured sufficient in HOSTING.md. Runs app + Postgres + Caddy + cron |
| Provider backups (weekly, optional) | $1.20 / month | 20% of the server price on DigitalOcean |
| Domain name | ~$10–20 / **year** (~$1–2 / month) | Owner's choice of registrar |
| HTTPS certificate | $0 | Let's Encrypt via Caddy |
| Email sending | $0 on free tiers at this volume | Many SMTP providers offer a free tier of a few thousand emails/month |
| Push notifications | $0 | Web Push with self-generated VAPID keys |
| Off-site backups | $0 on free tiers | e.g. Cloudflare R2 / Backblaze B2 free allowance covers small dumps |
| Analytics | $0 | Built in, cookieless |
| Uptime monitoring | $0 | Free tier of any uptime checker (optional) |
| Stripe | $0 monthly | Per-transaction fees only (not a recurring cost); check Stripe's current US pricing |
| **Estimated total** | **~$6–7 / month + domain (~$1–2/month)** | Replaces the earlier $15–17 estimate after measuring the app on a 1 GB server |

Compared with marketplace commission of roughly 20%: on a $1,500 trip, about $300 stays with the business, minus Stripe's transaction fee.

Optional later costs (not needed now): a 2 GB server (~$12/month) only if monitoring shows sustained need; managed Postgres (~$15+/month) if the owner prefers not to manage backups.
