#!/usr/bin/env bash
# One-time setup of the PRIVATE STAGING site on Google Cloud. Run it in Google Cloud Shell, which is already signed in
# as the owner. Safe to run again: anything that already exists is kept.
#
# It works ONLY inside a new, separate project (fow-staging-…). It never changes another project, never changes the
# Cloud Shell default project, and creates no downloadable keys.
#
# Creates:
#   - project + billing link, required APIs
#   - image repository (keeps the 2 newest images)
#   - private file bucket (no public access) + one storage key for the app, stored only in Secret Manager
#   - ONE Secret Manager secret with all app settings (database string, random app secrets, preview password)
#   - 4 least-privilege service accounts: app runtime, GitHub deployer, budget guard, Pub/Sub sender
#   - the two Cloud Run services as safe placeholders with max 1 instance each (GitHub replaces the placeholders)
#   - a GitHub trust that only the given repository's main branch can use (keyless; no Google keys exist)
#   - a $2 budget: e-mail alerts at $0.50, $1 and $2, and an AUTOMATIC lockdown of the website at $2
#   - a Cloud Run CPU quota cap for the region (best effort; reported if Google refuses it)
#
# Inputs: PREVIEW_PW (environment), GitHub repository (asked), Neon connection string (asked, hidden).
set -euo pipefail

P="${GCP_PROJECT:-fow-staging-uol7vb}"
R=us-west1
export CLOUDSDK_CORE_PROJECT="$P"   # applies to this script only; the Cloud Shell default is left alone
HELLO=us-docker.pkg.dev/cloudrun/container/hello
LOCK_AT_USD=2

say() { printf '\n== %s\n' "$*"; }
exists() { "$@" >/dev/null 2>&1; }

[ -n "${PREVIEW_PW:-}" ] || { echo "PREVIEW_PW is not set. Paste the whole block from the instructions."; exit 1; }
[ ${#PREVIEW_PW} -ge 12 ] || { echo "PREVIEW_PW must be at least 12 characters."; exit 1; }
read -rp "GitHub repository for this website (yourname/FreedomOnWheelsRentals): " GITHUB_REPO
[[ "$GITHUB_REPO" =~ ^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$ ]] || { echo "Expected the form yourname/RepositoryName."; exit 1; }
read -rsp "Paste the Neon connection string (hidden), then press Enter: " DB; echo
[[ "$DB" =~ ^postgres(ql)?://[^[:space:]]+$ ]] || { echo "That does not look like a Neon connection string (postgresql://...)."; exit 1; }

say "Billing account"
mapfile -t BAS < <(gcloud billing accounts list --filter=open=true --format='value(name,displayName)')
[ ${#BAS[@]} -gt 0 ] || { echo "No active billing account. Finish the Google Cloud sign-up (billing) first."; exit 1; }
if [ ${#BAS[@]} -eq 1 ]; then BA="${BAS[0]%%$'\t'*}"
else
  printf '%s\n' "${BAS[@]}" | nl
  read -rp "Several billing accounts. Number of the one to use for this website: " n
  BA="$(printf '%s\n' "${BAS[@]}" | sed -n "${n}p" | cut -f1)"; [ -n "$BA" ] || { echo "Invalid choice."; exit 1; }
fi
echo "Using billing account $BA"

say "Project $P"
exists gcloud projects describe "$P" || gcloud projects create "$P" --name "FOW staging" --quiet
gcloud billing projects link "$P" --billing-account "$BA" --quiet >/dev/null
NUM="$(gcloud projects describe "$P" --format='value(projectNumber)')"

say "Enabling services (1-3 minutes)"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com storage.googleapis.com \
  pubsub.googleapis.com billingbudgets.googleapis.com cloudquotas.googleapis.com --quiet

RT="fow-runtime@$P.iam.gserviceaccount.com"     # the website
DP="fow-deployer@$P.iam.gserviceaccount.com"    # GitHub Actions (keyless)
GD="fow-guard@$P.iam.gserviceaccount.com"       # budget kill switch
PS="fow-push@$P.iam.gserviceaccount.com"        # identity Pub/Sub uses to call the guard

say "Service accounts"
for sa in fow-runtime fow-deployer fow-guard fow-push; do
  exists gcloud iam service-accounts describe "$sa@$P.iam.gserviceaccount.com" || gcloud iam service-accounts create "$sa" --quiet
done
sleep 15   # new service accounts take a few seconds to become usable in policies

say "Image repository"
exists gcloud artifacts repositories describe fow --location $R || \
  gcloud artifacts repositories create fow --repository-format docker --location $R --quiet
POLICY="$(mktemp)"
printf '%s' '[{"name":"keep-2","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":2}},{"name":"old","action":{"type":"Delete"},"condition":{"tagState":"ANY","olderThan":"86400s"}}]' > "$POLICY"
gcloud artifacts repositories set-cleanup-policies fow --location $R --policy "$POLICY" --no-dry-run --quiet >/dev/null
rm -f "$POLICY"

say "Private file bucket"
B="$P-files"
exists gcloud storage buckets describe "gs://$B" || \
  gcloud storage buckets create "gs://$B" --location $R --uniform-bucket-level-access --public-access-prevention --quiet
gcloud storage buckets add-iam-policy-binding "gs://$B" --member "serviceAccount:$RT" --role roles/storage.objectAdmin --quiet >/dev/null

say "App settings (one Secret Manager secret)"
if ! exists gcloud secrets describe fow-app-env; then
  read -r KEYID KEYSECRET < <(gcloud storage hmac create "$RT" --format='value(metadata.accessId,secret)')
  [ -n "${KEYSECRET:-}" ] || { echo "Could not create the storage key. Run the block again in a minute."; exit 1; }
  rnd() { openssl rand -hex 32; }
  # Piped straight into Secret Manager: never written to disk, never printed.
  printf '%s\n' "DATABASE_URL=$DB" "APP_SECRET=$(rnd)" "CRON_SECRET=$(rnd)" "PREVIEW_ACCESS_PASSWORD=$PREVIEW_PW" \
    "REQUIRE_ADMIN_MFA=no" "S3_ENDPOINT=https://storage.googleapis.com" "S3_BUCKET=$B" "S3_REGION=auto" \
    "S3_ACCESS_KEY_ID=$KEYID" "S3_SECRET_ACCESS_KEY=$KEYSECRET" \
    | gcloud secrets create fow-app-env --replication-policy automatic --data-file=- --quiet >/dev/null
  unset KEYSECRET
else echo "already exists (kept)"; fi
unset DB
for m in "$RT" "$DP"; do
  gcloud secrets add-iam-policy-binding fow-app-env --member "serviceAccount:$m" --role roles/secretmanager.secretAccessor --quiet >/dev/null
done

say "Cloud Run services (placeholders, max 1 instance each)"
LIMITS=(--region "$R" --min-instances 0 --max-instances 1 --cpu 1 --memory 512Mi --concurrency 40 --timeout 60 --cpu-throttling --no-cpu-boost --quiet)
exists gcloud run services describe fow --region $R || \
  gcloud run deploy fow --image $HELLO --service-account "$RT" --allow-unauthenticated "${LIMITS[@]}" >/dev/null
exists gcloud run services describe fow-guard --region $R || \
  gcloud run deploy fow-guard --image $HELLO --service-account "$GD" --no-allow-unauthenticated "${LIMITS[@]}" >/dev/null
GUARD_URL="$(gcloud run services describe fow-guard --region $R --format='value(status.url)')"

say "Permissions (least privilege)"
# GitHub deployer: may deploy new versions of existing services, but cannot change who can access them.
gcloud projects add-iam-policy-binding "$P" --member "serviceAccount:$DP" --role roles/run.developer --condition=None --quiet >/dev/null
gcloud artifacts repositories add-iam-policy-binding fow --location $R --member "serviceAccount:$DP" --role roles/artifactregistry.writer --quiet >/dev/null
for sa in "$RT" "$GD"; do
  gcloud iam service-accounts add-iam-policy-binding "$sa" --member "serviceAccount:$DP" --role roles/iam.serviceAccountUser --quiet >/dev/null
done
# Budget guard: may change access to the website service only.
gcloud run services add-iam-policy-binding fow --region $R --member "serviceAccount:$GD" --role roles/run.admin --quiet >/dev/null
# Pub/Sub sender: may call the guard only.
gcloud run services add-iam-policy-binding fow-guard --region $R --member "serviceAccount:$PS" --role roles/run.invoker --quiet >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$PS" --role roles/iam.serviceAccountTokenCreator \
  --member "serviceAccount:service-$NUM@gcp-sa-pubsub.iam.gserviceaccount.com" --quiet >/dev/null 2>&1 || true

say "Budget with automatic lockdown at \$$LOCK_AT_USD"
exists gcloud pubsub topics describe fow-budget || gcloud pubsub topics create fow-budget --quiet >/dev/null
gcloud pubsub topics add-iam-policy-binding fow-budget --role roles/pubsub.publisher \
  --member "serviceAccount:billing-budget-alert@system.gserviceaccount.com" --quiet >/dev/null 2>&1 || true
exists gcloud pubsub subscriptions describe fow-budget-guard || \
  gcloud pubsub subscriptions create fow-budget-guard --topic fow-budget --push-endpoint "$GUARD_URL/" \
    --push-auth-service-account "$PS" --ack-deadline 60 --message-retention-duration 1d --quiet >/dev/null
BUDGET_NOTE="created"
if gcloud billing budgets list --billing-account "$BA" --format='value(displayName)' 2>/dev/null | grep -qx "fow staging"; then BUDGET_NOTE="already exists (kept)"
elif ! gcloud billing budgets create --billing-account "$BA" --display-name "fow staging" --budget-amount ${LOCK_AT_USD}USD \
      --filter-projects "projects/$P" --threshold-rule percent=0.25 --threshold-rule percent=0.5 --threshold-rule percent=1.0 \
      --notifications-rule-pubsub-topic "projects/$P/topics/fow-budget" --quiet >/dev/null; then
  BUDGET_NOTE="NOT CREATED - tell Claude"
fi
echo "budget: $BUDGET_NOTE"

say "Cloud Run CPU quota cap (best effort)"
QUOTA_NOTE="not applied (Google did not offer a matching quota); the 1-instance limits and the lockdown still apply"
QID="$(gcloud beta quotas info list --service=run.googleapis.com --format='value(quotaId)' 2>/dev/null \
       | grep -iE 'cpu' | grep -iE 'alloc' | grep -viE 'gpu' | head -1 || true)"
if exists gcloud beta quotas preferences describe fow-cpu-cap; then QUOTA_NOTE="requested earlier (kept)"
elif [ -n "$QID" ] && gcloud beta quotas preferences create --service=run.googleapis.com --quota-id="$QID" \
     --preferred-value=3000 --dimensions=region=$R --preference-id=fow-cpu-cap \
     --justification="Cost cap for a small staging site" --quiet >/dev/null 2>&1; then
  QUOTA_NOTE="requested: $QID = 3000 milli-vCPU in $R (enough for the site, a deploy overlap and the guard)"
fi
echo "quota: $QUOTA_NOTE"

say "Keyless GitHub trust (only $GITHUB_REPO, main branch)"
exists gcloud iam workload-identity-pools describe github --location global || \
  gcloud iam workload-identity-pools create github --location global --display-name "GitHub deploys" --quiet
exists gcloud iam workload-identity-pools providers describe github --location global --workload-identity-pool github || \
  gcloud iam workload-identity-pools providers create-oidc github --location global --workload-identity-pool github \
    --issuer-uri https://token.actions.githubusercontent.com \
    --attribute-mapping "google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition "assertion.repository=='$GITHUB_REPO' && assertion.ref=='refs/heads/main'" --quiet
gcloud iam service-accounts add-iam-policy-binding "$DP" --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository/$GITHUB_REPO" \
  --quiet >/dev/null

cat <<EOF

==================================================================
 DONE. Send this ONE line back to Claude (it contains no secrets):

   STAGING-READY project=$P number=$NUM repo=$GITHUB_REPO budget=$( [ "$BUDGET_NOTE" = "NOT CREATED - tell Claude" ] && echo missing || echo ok ) quota=$( [[ "$QUOTA_NOTE" == requested* ]] && echo ok || echo none )

 Placeholder address (shows a Google sample page until the first deploy):
   https://fow-$NUM.$R.run.app
==================================================================
EOF
