# Recurring cost estimate (target: under $20/month)

Prices are **approximate, from general knowledge, and must be re-checked before any purchase**. Nothing has been purchased.

| Item | Typical range | Notes |
|------|---------------|-------|
| VPS (1–2 vCPU, 2 GB RAM, 50 GB disk), US region | ~$12 / month | Recommended in HOSTING.md. Runs app + Postgres + Caddy + cron |
| Provider snapshots (weekly) | ~$2.40 / month | 20% of the server price on DigitalOcean |
| Domain name | ~$10–20 / **year** (~$1–2 / month) | Owner's choice of registrar |
| HTTPS certificate | $0 | Let's Encrypt via Caddy |
| Email sending | $0 on free tiers at this volume | Many SMTP providers offer a free tier of a few thousand emails/month |
| Push notifications | $0 | Web Push with self-generated VAPID keys |
| Off-site backups | $0 on free tiers | e.g. Cloudflare R2 / Backblaze B2 free allowance covers small dumps |
| Analytics | $0 | Built in, cookieless |
| Uptime monitoring | $0 | Free tier of any uptime checker (optional) |
| Stripe | $0 monthly | Per-transaction fees only (not a recurring cost); check Stripe's current US pricing |
| **Estimated total** | **~$15–17 / month** | Under $20. Revised upward in Assignment #002 after checking 2026 prices (see HOSTING.md) |

Compared with marketplace commission of roughly 20%: on a $1,500 trip, about $300 stays with the business, minus Stripe's transaction fee.

Optional later costs (not needed now): a larger VPS if traffic grows; managed Postgres (~$15+/month) if the owner prefers not to manage backups.
