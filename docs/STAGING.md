# Private staging (Google Cloud Run + Neon), $0/month target

A permanent https address for testing on any phone or computer, always private:
password gate on every page, `SITE_MODE=preview` (not indexable), simulated payments, test accounts only.

How it works: every push to `main` on GitHub runs `.github/workflows/deploy-staging.yml`. It builds the app,
applies database migrations, adds test data where missing (never overwrites your edits) and deploys to Cloud Run.
GitHub proves its identity to Google with a short-lived token that only this repository's `main` branch can get.
No Google key exists anywhere.

## One-time owner setup
1. Private GitHub repository connected to Claude (GITHUB-SETUP.md, option A).
2. Neon: sign up free (no card) and create a project in **US West (Oregon)**. Copy the connection string.
3. Google Cloud: sign up and finish billing (a card is required by Google; new accounts start on a free trial).
4. Open Cloud Shell (the `>_` icon at console.cloud.google.com), paste the setup block Claude gives you and press Enter.
   Paste the Neon string when asked. It ends by printing `STAGING-READY project=… number=…`. Send that line to Claude.

The setup block is `deploy/cloudrun/staging-bootstrap.sh`.

## Spending protection
- Cloud Run: max 1 instance, scales to zero, CPU billed only during requests.
- Images: only the 2 newest are kept.
- Secrets: 1 Secret Manager secret. Files: a private bucket in us-west1, inside the 5 GB free tier (*verify*).
- Budget: $1 with e-mail alerts. An alert does not stop spending.
- Neon: free plan with no card, so it suspends instead of charging.
- Emergency stop: in Cloud Run, select service `fow` → Security → "Require authentication". Or delete the project.
