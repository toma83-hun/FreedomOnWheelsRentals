#!/usr/bin/env bash
# One-time setup of the PRIVATE STAGING site on Google Cloud. The owner pastes this into Google Cloud Shell
# (console.cloud.google.com → the >_ icon), which is already signed in as the owner. Nothing to install.
#
# Creates: a separate project, the image repository (keeps 2 images), a private file bucket, the app's secrets in
# ONE Secret Manager secret, two least-privilege service accounts, a GitHub trust that only this one repository can
# use to deploy (no keys are created or downloaded), and a $1 budget with e-mail alerts.
# Staging is always: password-gated (PREVIEW_ACCESS_PASSWORD), SITE_MODE=preview, simulated payments, test data.
#
# Inputs (asked if not set): PREVIEW_PW, GITHUB_REPO (owner/name), the Neon connection string (typed hidden).
set -euo pipefail
P="${GCP_PROJECT:-fow-staging-uol7vb}"; R=us-west1
[ -n "${GITHUB_REPO:-}" ] || read -rp "GitHub repository (yourname/FreedomOnWheelsRentals): " GITHUB_REPO
[ -n "${PREVIEW_PW:-}" ] || read -rp "Preview password to use: " PREVIEW_PW
read -rsp "Paste the Neon connection string (hidden), then Enter: " DB; echo
case "$DB" in postgres://*|postgresql://*) ;; *) echo "That does not look like a Neon connection string."; exit 1;; esac

BA="$(gcloud billing accounts list --filter=open=true --format='value(name)' --limit=1)"
[ -n "$BA" ] || { echo "No active billing account. Finish Google Cloud sign-up (billing) first."; exit 1; }
gcloud projects describe "$P" >/dev/null 2>&1 || gcloud projects create "$P" --name "FOW staging"
gcloud billing projects link "$P" --billing-account "$BA" >/dev/null
gcloud config set project "$P" >/dev/null
echo "Enabling services (1-2 minutes)..."
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  iamcredentials.googleapis.com sts.googleapis.com storage.googleapis.com billingbudgets.googleapis.com
NUM="$(gcloud projects describe "$P" --format='value(projectNumber)')"
RT="fow-runtime@$P.iam.gserviceaccount.com"; DP="fow-deployer@$P.iam.gserviceaccount.com"

gcloud artifacts repositories describe fow --location $R >/dev/null 2>&1 || \
  gcloud artifacts repositories create fow --repository-format docker --location $R
printf '%s' '[{"name":"keep-2","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":2}},{"name":"old","action":{"type":"Delete"},"condition":{"tagState":"ANY","olderThan":"86400s"}}]' > /tmp/fow-ar.json
gcloud artifacts repositories set-cleanup-policies fow --location $R --policy /tmp/fow-ar.json --no-dry-run >/dev/null

for sa in fow-runtime fow-deployer; do
  gcloud iam service-accounts describe "$sa@$P.iam.gserviceaccount.com" >/dev/null 2>&1 || gcloud iam service-accounts create $sa
done
sleep 10   # new service accounts take a few seconds to become usable

B="$P-files"
gcloud storage buckets describe "gs://$B" >/dev/null 2>&1 || \
  gcloud storage buckets create "gs://$B" --location $R --uniform-bucket-level-access --public-access-prevention
gcloud storage buckets add-iam-policy-binding "gs://$B" --member "serviceAccount:$RT" --role roles/storage.objectAdmin >/dev/null

if ! gcloud secrets describe fow-app-env >/dev/null 2>&1; then
  read -r KEYID KEYSECRET < <(gcloud storage hmac create "$RT" --format='value(metadata.accessId,secret)')
  rnd() { openssl rand -hex 32; }
  printf '%s\n' "DATABASE_URL=$DB" "APP_SECRET=$(rnd)" "CRON_SECRET=$(rnd)" "PREVIEW_ACCESS_PASSWORD=$PREVIEW_PW" \
    "REQUIRE_ADMIN_MFA=no" "S3_ENDPOINT=https://storage.googleapis.com" "S3_BUCKET=$B" "S3_REGION=auto" \
    "S3_ACCESS_KEY_ID=$KEYID" "S3_SECRET_ACCESS_KEY=$KEYSECRET" | gcloud secrets create fow-app-env --replication-policy automatic --data-file=- >/dev/null
fi
for m in "$RT" "$DP"; do
  gcloud secrets add-iam-policy-binding fow-app-env --member "serviceAccount:$m" --role roles/secretmanager.secretAccessor >/dev/null
done

gcloud projects add-iam-policy-binding "$P" --member "serviceAccount:$DP" --role roles/run.admin --condition=None >/dev/null
gcloud artifacts repositories add-iam-policy-binding fow --location $R --member "serviceAccount:$DP" --role roles/artifactregistry.writer >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$RT" --member "serviceAccount:$DP" --role roles/iam.serviceAccountUser >/dev/null

gcloud iam workload-identity-pools describe github --location global >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create github --location global --display-name "GitHub deploys"
gcloud iam workload-identity-pools providers describe github --location global --workload-identity-pool github >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc github --location global --workload-identity-pool github \
    --issuer-uri https://token.actions.githubusercontent.com \
    --attribute-mapping "google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition "assertion.repository=='$GITHUB_REPO' && assertion.ref=='refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding "$DP" --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository/$GITHUB_REPO" >/dev/null

gcloud billing budgets list --billing-account "$BA" --format='value(displayName)' 2>/dev/null | grep -q "fow staging" || \
  gcloud billing budgets create --billing-account "$BA" --display-name "fow staging" --budget-amount 1USD \
    --filter-projects "projects/$P" --threshold-rule percent=0.5 --threshold-rule percent=1.0 --threshold-rule percent=5.0 \
    >/dev/null 2>&1 || echo "NOTE: budget alert not created automatically; create a \$1 budget in Billing > Budgets."

echo
echo "=================================================================="
echo " DONE. Send this line back to Claude:"
echo "   STAGING-READY project=$P number=$NUM repo=$GITHUB_REPO"
echo "=================================================================="
