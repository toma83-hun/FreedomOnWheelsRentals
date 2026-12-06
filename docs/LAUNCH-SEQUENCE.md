# Launch sequence: one ordered list, zero recurring cost

Nothing below has been purchased, created or activated. Each step needs the owner's go-ahead. Prices and free-plan
limits marked *verify* were checked on 2026-12-04 and must be re-checked on the provider's page on the day.
Technical detail for each step: **CLOUD-DEPLOYMENT.md §4** (runbook) and **§3** (spending protection).

## Before anything: what must be true
- [ ] Prices, deposit and fees in **Admin → Pricing** and **Admin → Calendar & prices** are the owner's real numbers, then confirmed there.
- [ ] Policies in **Admin → Settings** have been reviewed and approved by the owner. The drafts are drafts.
- [ ] The rental agreement has been reviewed by the owner (and ideally a lawyer).
- [ ] Real photos are imported (PHOTO-IMPORT.md) and the vehicle details are checked, then "verified" is ticked on each RV.
- [ ] The Winnebago stays hidden until its details are confirmed.

## Order of steps
| # | Step | Account / cost | Spending protection to set **before** using it |
|---|------|----------------|------------------------------------------------|
| 1 | Private GitHub repository (GITHUB-SETUP.md) | Free | Free plan, no payment method, so Actions stop at the free minutes |
| 2 | Domain: **freedomonwheelsrentals.com** (owner already has it; confirm where it is registered and who controls its DNS) | Existing renewal cost only | Turn on 2-step verification. Decide on auto-renew deliberately. WHOIS privacy is free there |
| 3 | Neon database (US West) | Free plan | **No payment method.** At the limit it suspends instead of charging |
| 4 | Cloudflare R2 file storage (private bucket) | Free up to 10 GB (*verify*). Needs a card on file | Private bucket only, no public `r2.dev` URL, upload size limits (already in the app). Set a billing notification in Cloudflare |
| 5 | Resend email (verify the domain's SPF/DKIM) | Free 3,000/month, 100/day (*verify*) | **No payment method.** At the limit, email is refused, not billed |
| 6 | Google Cloud Run (app hosting) | Free tier. A billing account with a card is required | Do these **before** the first deploy: `deploy.sh budget` (alerts at $0.50/$1/$5), project spend cap if offered, `--max-instances 1` (in the script), know `deploy.sh lockdown` |
| 7 | Cloudflare Worker in front of the site | Free 100,000 requests/day | Free plan with no paid add-ons. At the limit it returns errors rather than billing |
| 8 | Backblaze B2 off-site backups | Free 10 GB (*verify*) | No payment method, or caps set to $0 in "Caps & Alerts" |
| 9 | Stripe in **test mode** only | No monthly fee | Test keys only. Don't turn on paid add-ons (Stripe Tax, Billing, Radar for Fraud Teams, Atlas) |
| 10 | Test on the real domain while still `SITE_MODE=preview` | — | The site stays password-gated and non-indexed |
| 11 | **Owner decision:** go live | — | Switch on online booking in Admin → Settings. Live Stripe keys and `ALLOW_LIVE_PAYMENTS=yes` only on the owner's explicit approval |

## Every charge that could happen, and what stops it
| Possible charge | When it could happen | Protection |
|---|---|---|
| Domain renewal | Yearly | Calendar reminder. Turn off auto-renew if the business stops |
| Google Cloud Run compute | A flood of traffic to the hidden `run.app` address, or real traffic well above the free tier | max 1 instance (worst case about $60/month for a 24/7 flood), budget e-mail alerts, `deploy.sh lockdown` kill switch, origin lock. **A budget only alerts; it does not stop spending** |
| Google storage (Artifact Registry, Secret Manager, egress) | Old images or secrets pile up, or big downloads | Cleanup keeps 2 images, 1 secret. The Worker caches photos |
| Google free trial ending | If a trial account is upgraded to a paid account | Only upgrade when step 6 is reached. Watch the billing page |
| Cloudflare R2 | Beyond 10 GB or the free operation counts | Files are small. Upload limits and rate limits are already in the app. Billing notification |
| Stripe transaction fees | Only on real payments after go-live | Per transaction, no monthly fee. Check Stripe's US pricing page before going live |
| Stripe dispute (chargeback) fee | If a guest disputes a real charge | Clear terms, signed agreement and ID checks are already in the booking flow |
| Stripe paid add-ons | Only if switched on in the Stripe dashboard | Leave them off |
| Paid "upgrade" prompts (Neon, Resend, Cloudflare, GitHub) | When a free limit is reached | No card on those accounts, so they stop instead |
| Advertising | Never, unless the owner starts it | Not set up and not planned |

## Not part of this sequence
Insurance (owner's own decision, not researched here), paid ads, paid subscriptions, and Outdoorsy/RVshare links.
