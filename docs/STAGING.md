# Private staging (Google Cloud Run + Neon), $0/month target

A permanent https address for testing on any phone, always private:
- a password gate on every page;
- `SITE_MODE=preview`, so search engines don't index it;
- simulated payments and test accounts only.

## How deployment works
- `deploy/cloudrun/staging-bootstrap.sh` sets everything up in a **new, separate** Google Cloud project, `fow-staging-…`. The owner runs it once in Cloud Shell. It never touches another project, and it doesn't change Cloud Shell's default project.
- On every push to `main`, `.github/workflows/deploy-staging.yml` first runs the automated tests: type check, lint, and unit and integration tests against PostgreSQL. **Only if they pass** does it build the image, migrate the staging database, add missing test data (existing data is never overwritten) and deploy.
- The workflow refuses any project that isn't `fow-staging-…`. **There is no production workflow.** Production gets its own project and is deployed by hand (CLOUD-DEPLOYMENT.md), and only after the owner approves in writing.
- GitHub authenticates with a short-lived token. Only this repository's `main` branch can get one. No Google key exists anywhere, and no credential is stored in GitHub. The repository holds only the project id and number, which aren't secret.
- The deployer can release new versions. It can restore public access to the website, but the lockdown drill uses that only right after it took the site offline itself; it never reopens a site it finds already offline. It cannot alter the budget, the guard's permissions or Google's quota.
- **Preview password:** only a one-way scrypt hash (`PREVIEW_ACCESS_HASH` in `deploy/staging.env`) is committed. To rotate, replace the hash; the next deploy applies it and old browser sessions are logged out. The password itself is never stored, not even in Secret Manager.
- The setup script refuses any project that isn't `fow-staging-…` and labelled `purpose=fow-staging`. When run again, it re-applies and re-checks the GitHub trust, removing access for any other repository. It prints `STAGING-READY` only if every essential check passes: billing, the private bucket, the 1-instance limits, the guard being private, the budget linked to the guard, and the GitHub trust.

### If the GitHub repository is empty
The setup script only needs the repository's name. It trusts that name and creates placeholder services; it doesn't need any code.
1. Claude pushes the full history to the empty repository. That first push runs the tests. If setup hasn't been done yet, the deploy step just reports "not set up yet".
2. The owner runs the setup script and sends back the `STAGING-READY` line.
3. Claude commits the project number, and that push tests and deploys the real site.

## Spending protection
| Layer | What it does |
|---|---|
| Max 1 instance per service | The website and the guard can each run at most 1 container. Set by the setup script and enforced on every deploy |
| Scale to zero, CPU only during requests | Nothing is billed while no one is using it |
| Password gate | Without the password, visitors get only a tiny redirect. No pages, photos or downloads are served, which limits traffic charges |
| CPU quota cap (best effort) | Asks Google to cap Cloud Run CPU in the region at 3 vCPU. This applies even if someone changed the instance limit. The setup line reports `quota=ok` or `quota=none` |
| $2 budget, e-mail alerts at $0.50 / $1 / $2 | Alerts only. **Not a spending cap** |
| **Automatic lockdown when reported cost reaches $2** (not a guaranteed cap; see below) | The budget's Pub/Sub messages go to a private guard service (`scripts/budget-guard.mjs`). The guard removes public access to the website, so Google rejects requests before any compute runs. Data is kept. Undo: Cloud Run → `fow` → Security → *Allow unauthenticated invocations* |
| Proven on every deploy | A **lockdown drill** sends a test budget message: the site must go offline (403) within 5 minutes, then access is restored. The deploy also checks that genuine Cloud Billing messages reach the guard, and `budget-check.yml` re-checks daily (GitHub e-mails the owner if they stop) |
| Images | Only the 2 newest are kept (0.5 GB free) |
| Secrets | One Secret Manager secret |
| Neon | Free plan with no card: it suspends instead of charging |
| GitHub Actions | Free plan with no card: a hard stop at 2,000 minutes a month |
| Manual stop | Delete the project `fow-staging-…` (Google keeps it restorable for 30 days) |

## Costs that are still not hard-capped
1. **Billing data arrives late.** Google reports costs with a delay of hours, sometimes up to a day, so the lockdown can trigger after the $2 point. During that delay, the realistic worst case is a few dollars: compute is limited to 1 instance per service, and the gate blocks anything large.
2. **Storage keeps costing while the site is locked.** Locking stops traffic, not stored files. Files beyond 5 GB cost about $0.02/GB a month, and images beyond 0.5 GB about $0.10/GB a month (*verify*). Expected usage is far below both.
3. **The quota cap may be refused.** If Google doesn't accept it (`quota=none`), the 1-instance limits remain, but a changed workflow could raise them. The lockdown still applies.
4. **The lockdown covers only the website service.** Anything added to the project later by hand isn't covered.
5. **Anyone who can push to `main` can change the workflow.** Keep the repository private, with 2-step verification on GitHub.
6. **New Google accounts start on a free trial.** Usage is covered by trial credits, and Google doesn't charge the card unless the account is upgraded to paid (*verify on the sign-up page*).
