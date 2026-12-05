#!/usr/bin/env bash
# One-time setup of the PRIVATE STAGING site on Google Cloud. Run it in Google Cloud Shell, which is already signed in
# as the owner. Safe to run again: existing resources are re-checked and corrected where they differ.
#
# Scope: ONLY a project whose id starts with "fow-staging-" and that carries the label purpose=fow-staging.
# It never changes another project, never changes the Cloud Shell default project, and creates no downloadable keys.
#
# Creates and then VERIFIES:
#   - project (labelled) + billing link, required APIs
#   - image repository (keeps the 2 newest images), private file bucket (public access prevented)
#   - ONE Secret Manager secret with the app settings (database string, random app secrets, storage key)
#   - least-privilege service accounts: app runtime, GitHub deployer, budget guard, Pub/Sub sender
#   - the two Cloud Run services as placeholders limited to 1 instance each (GitHub replaces the placeholders)
#   - a keyless GitHub trust that only the given repository's main branch can use
#   - a $2 budget with e-mail alerts at $0.50, $1 and $2, whose messages go to the budget guard, which removes public
#     access from the website once reported cost reaches $2. NOT a guaranteed cap: Google reports costs with a delay,
#     so charges can exceed $2 before the lockdown happens.
#   - a Cloud Run CPU quota request (best effort; reported, not required)
# Prints STAGING-READY only if every essential check passes.
#
# Inputs: GitHub repository (asked), Neon connection string (asked, hidden). No password is needed here: the preview
# password is set at deploy time and rotated before the site is handed over.
set -euo pipefail
trap 'echo; echo "SETUP STOPPED at line $LINENO. Nothing is ready. Send a photo or copy of this screen to Claude."' ERR

P="${GCP_PROJECT:-fow-staging-uol7vb}"
R=us-west1
LOCK_AT_USD=2
HELLO=us-docker.pkg.dev/cloudrun/container/hello

[[ "$P" =~ ^fow-staging-[a-z0-9]{4,16}$ ]] || { echo "Refusing: this script only works on projects named fow-staging-…, not '$P'."; exit 1; }
export CLOUDSDK_CORE_PROJECT="$P"   # applies to this script only; the Cloud Shell default is left alone

say() { printf '\n== %s\n' "$*"; }
exists() { "$@" >/dev/null 2>&1; }
FAILS=()
problem() { FAILS+=("$1"); echo "PROBLEM: $1"; }
# json EXPR: evaluates a Python expression on JSON read from stdin (variable d); prints the result.
json() { python3 -c 'import json,sys; d=json.load(sys.stdin); r=eval(sys.argv[1]); print(r if r is not None else "")' "$1"; }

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
if exists gcloud projects describe "$P"; then
  [ "$(gcloud projects describe "$P" --format='value(labels.purpose)')" = "fow-staging" ] || \
    { echo "Refusing: project $P exists but is not labelled purpose=fow-staging."; exit 1; }
else
  gcloud projects create "$P" --name "FOW staging" --labels purpose=fow-staging --quiet
fi
gcloud billing projects link "$P" --billing-account "$BA" --quiet >/dev/null
NUM="$(gcloud projects describe "$P" --format='value(projectNumber)')"

say "Enabling services (1-3 minutes)"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com storage.googleapis.com logging.googleapis.com \
  pubsub.googleapis.com billingbudgets.googleapis.com cloudquotas.googleapis.com --quiet

RT="fow-runtime@$P.iam.gserviceaccount.com"     # the website
DP="fow-deployer@$P.iam.gserviceaccount.com"    # GitHub Actions (keyless)
GD="fow-guard@$P.iam.gserviceaccount.com"       # budget guard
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
gcloud storage buckets update "gs://$B" --public-access-prevention --quiet >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://$B" --member "serviceAccount:$RT" --role roles/storage.objectAdmin --quiet >/dev/null

say "App settings (one Secret Manager secret)"
if ! exists gcloud secrets describe fow-app-env; then
  read -r KEYID KEYSECRET < <(gcloud storage hmac create "$RT" --format='value(metadata.accessId,secret)')
  [ -n "${KEYSECRET:-}" ] || { echo "Could not create the storage key. Run the block again in a minute."; exit 1; }
  rnd() { openssl rand -hex 32; }
  # Piped straight into Secret Manager: never written to disk, never printed.
  printf '%s\n' "DATABASE_URL=$DB" "APP_SECRET=$(rnd)" "CRON_SECRET=$(rnd)" "REQUIRE_ADMIN_MFA=no" \
    "S3_ENDPOINT=https://storage.googleapis.com" "S3_BUCKET=$B" "S3_REGION=auto" \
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
for s in fow fow-guard; do gcloud run services update "$s" --region $R --max-instances 1 --quiet >/dev/null; done
GUARD_URL="$(gcloud run services describe fow-guard --region $R --format='value(status.url)')"

say "Permissions (least privilege)"
# GitHub deployer: deploys new versions; may restore public access to the website (used only by the lockdown drill);
# may publish to the budget topic (drill) and read logs (to confirm budget messages arrive).
gcloud projects add-iam-policy-binding "$P" --member "serviceAccount:$DP" --role roles/run.developer --condition=None --quiet >/dev/null
gcloud projects add-iam-policy-binding "$P" --member "serviceAccount:$DP" --role roles/logging.viewer --condition=None --quiet >/dev/null
gcloud artifacts repositories add-iam-policy-binding fow --location $R --member "serviceAccount:$DP" --role roles/artifactregistry.writer --quiet >/dev/null
for sa in "$RT" "$GD"; do
  gcloud iam service-accounts add-iam-policy-binding "$sa" --member "serviceAccount:$DP" --role roles/iam.serviceAccountUser --quiet >/dev/null
done
gcloud run services add-iam-policy-binding fow --region $R --member "serviceAccount:$DP" --role roles/run.admin --quiet >/dev/null
# Budget guard: may change access to the website service only.
gcloud run services add-iam-policy-binding fow --region $R --member "serviceAccount:$GD" --role roles/run.admin --quiet >/dev/null
# Pub/Sub sender: may call the guard only.
gcloud run services add-iam-policy-binding fow-guard --region $R --member "serviceAccount:$PS" --role roles/run.invoker --quiet >/dev/null
# Only needed by projects created before April 2021; harmless otherwise.
gcloud iam service-accounts add-iam-policy-binding "$PS" --role roles/iam.serviceAccountTokenCreator \
  --member "serviceAccount:service-$NUM@gcp-sa-pubsub.iam.gserviceaccount.com" --quiet >/dev/null 2>&1 || true

say "Budget messages to the guard"
exists gcloud pubsub topics describe fow-budget || gcloud pubsub topics create fow-budget --quiet >/dev/null
gcloud pubsub topics add-iam-policy-binding fow-budget --member "serviceAccount:$DP" --role roles/pubsub.publisher --quiet >/dev/null
# Cloud Billing's publishing identity. Normally granted automatically when a budget is linked to a topic; added here as
# well. Whether messages really arrive is checked end to end after the first deploy.
if gcloud pubsub topics add-iam-policy-binding fow-budget --role roles/pubsub.publisher \
     --member "serviceAccount:billing-budget-alert@system.gserviceaccount.com" --quiet >/dev/null 2>&1; then PUB=ok; else PUB=auto; fi
if exists gcloud pubsub subscriptions describe fow-budget-guard; then
  gcloud pubsub subscriptions modify-push-config fow-budget-guard --push-endpoint "$GUARD_URL/" --push-auth-service-account "$PS" --quiet >/dev/null
else
  gcloud pubsub subscriptions create fow-budget-guard --topic fow-budget --push-endpoint "$GUARD_URL/" \
    --push-auth-service-account "$PS" --ack-deadline 60 --message-retention-duration 1d --quiet >/dev/null
fi

say "Budget (\$$LOCK_AT_USD, alerts + automatic lockdown; not a guaranteed cap)"
BUDGET_ARGS=(--budget-amount "${LOCK_AT_USD}USD" --filter-projects "projects/$P"
  --notifications-rule-pubsub-topic "projects/$P/topics/fow-budget")
BUDGET="$(gcloud billing budgets list --billing-account "$BA" --format=json | json '[b["name"] for b in d if b.get("displayName")=="fow staging"][0] if any(b.get("displayName")=="fow staging" for b in d) else None')"
if [ -z "$BUDGET" ]; then
  gcloud billing budgets create --billing-account "$BA" --display-name "fow staging" "${BUDGET_ARGS[@]}" \
    --threshold-rule percent=0.25 --threshold-rule percent=0.5 --threshold-rule percent=1.0 --quiet >/dev/null
else
  gcloud billing budgets update "$BUDGET" --billing-account "$BA" "${BUDGET_ARGS[@]}" --quiet >/dev/null
fi

say "Cloud Run CPU quota request (best effort, not required)"
QUOTA=none
QID="$(gcloud beta quotas info list --service=run.googleapis.com --format='value(quotaId)' 2>/dev/null \
       | grep -iE 'cpu' | grep -iE 'alloc' | grep -viE 'gpu' | head -1 || true)"
if exists gcloud beta quotas preferences describe fow-cpu-cap; then QUOTA=ok
elif [ -n "$QID" ] && gcloud beta quotas preferences create --service=run.googleapis.com --quota-id="$QID" \
     --preferred-value=3000 --dimensions=region=$R --preference-id=fow-cpu-cap \
     --justification="Cost cap for a small staging site" --quiet >/dev/null 2>&1; then QUOTA=ok; fi
echo "quota: $QUOTA"

say "Keyless GitHub trust (only $GITHUB_REPO, main branch)"
COND="assertion.repository=='$GITHUB_REPO' && assertion.ref=='refs/heads/main'"
MAP="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref"
ISSUER=https://token.actions.githubusercontent.com
PRINCIPAL="principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository/$GITHUB_REPO"
if exists gcloud iam workload-identity-pools describe github --location global; then
  case "$(gcloud iam workload-identity-pools describe github --location global --format=json | json 'd.get("state")+("/disabled" if d.get("disabled") else "")')" in
    DELETED*) gcloud iam workload-identity-pools undelete github --location global --quiet >/dev/null ;;
  esac
  gcloud iam workload-identity-pools update github --location global --no-disabled --quiet >/dev/null
else
  gcloud iam workload-identity-pools create github --location global --display-name "GitHub deploys" --quiet >/dev/null
fi
if exists gcloud iam workload-identity-pools providers describe github --location global --workload-identity-pool github; then
  PJ="$(gcloud iam workload-identity-pools providers describe github --location global --workload-identity-pool github --format=json)"
  [ "$(json 'd.get("state")' <<<"$PJ")" = "DELETED" ] && \
    gcloud iam workload-identity-pools providers undelete github --location global --workload-identity-pool github --quiet >/dev/null
  # Re-apply the expected settings so a changed repository, branch rule or issuer is corrected, not kept.
  gcloud iam workload-identity-pools providers update-oidc github --location global --workload-identity-pool github \
    --issuer-uri "$ISSUER" --attribute-mapping "$MAP" --attribute-condition "$COND" --no-disabled --quiet >/dev/null
else
  gcloud iam workload-identity-pools providers create-oidc github --location global --workload-identity-pool github \
    --issuer-uri "$ISSUER" --attribute-mapping "$MAP" --attribute-condition "$COND" --quiet >/dev/null
fi
gcloud iam service-accounts add-iam-policy-binding "$DP" --role roles/iam.workloadIdentityUser --member "$PRINCIPAL" --quiet >/dev/null
# Remove any other identity allowed to act as the deployer (e.g. an old repository name).
for m in $(gcloud iam service-accounts get-iam-policy "$DP" --format=json | json '" ".join(m for b in d.get("bindings",[]) if b["role"]=="roles/iam.workloadIdentityUser" for m in b["members"])'); do
  [ "$m" = "$PRINCIPAL" ] || gcloud iam service-accounts remove-iam-policy-binding "$DP" --role roles/iam.workloadIdentityUser --member "$m" --quiet >/dev/null
done

say "Verifying"
[ "$(gcloud billing projects describe "$P" --format='value(billingEnabled)')" = "True" ] || problem "billing is not enabled on $P"
[ "$(gcloud storage buckets describe "gs://$B" --format=json | json 'd.get("public_access_prevention")')" = "enforced" ] || problem "file bucket is not protected from public access"
exists gcloud secrets describe fow-app-env || problem "app settings secret is missing"
for s in fow fow-guard; do
  [ "$(gcloud run services describe "$s" --region $R --format=json | json 'd["spec"]["template"]["metadata"]["annotations"].get("autoscaling.knative.dev/maxScale")')" = "1" ] \
    || problem "$s is not limited to 1 instance"
done
GP="$(gcloud run services get-iam-policy fow-guard --region $R --format=json)"
[ "$(json 'any(m in ("allUsers","allAuthenticatedUsers") for b in d.get("bindings",[]) for m in b["members"])' <<<"$GP")" = "False" ] || problem "the budget guard is publicly reachable"
[ "$(json '"serviceAccount:'"$PS"'" in [m for b in d.get("bindings",[]) if b["role"]=="roles/run.invoker" for m in b["members"]]' <<<"$GP")" = "True" ] || problem "Pub/Sub cannot call the budget guard"
[ "$(gcloud run services get-iam-policy fow --region $R --format=json | json '"serviceAccount:'"$GD"'" in [m for b in d.get("bindings",[]) if b["role"]=="roles/run.admin" for m in b["members"]]')" = "True" ] || problem "the budget guard cannot lock the website"
SJ="$(gcloud pubsub subscriptions describe fow-budget-guard --format=json)"
[ "$(json 'd.get("pushConfig",{}).get("pushEndpoint")' <<<"$SJ")" = "$GUARD_URL/" ] || problem "budget messages are not sent to the guard"
[ "$(json 'd.get("pushConfig",{}).get("oidcToken",{}).get("serviceAccountEmail")' <<<"$SJ")" = "$PS" ] || problem "budget messages are not authenticated"
BJ="$(gcloud billing budgets list --billing-account "$BA" --format=json)"
[ "$(json '[b for b in d if b.get("displayName")=="fow staging"][0]["amount"]["specifiedAmount"]["units"] if any(b.get("displayName")=="fow staging" for b in d) else None' <<<"$BJ")" = "$LOCK_AT_USD" ] || problem "budget amount is not \$$LOCK_AT_USD"
[ "$(json '[b for b in d if b.get("displayName")=="fow staging"][0].get("notificationsRule",{}).get("pubsubTopic") if any(b.get("displayName")=="fow staging" for b in d) else None' <<<"$BJ")" = "projects/$P/topics/fow-budget" ] || problem "budget is not connected to the lockdown"
[ "$(json 'any(p in ("projects/'"$NUM"'","projects/'"$P"'") for b in d if b.get("displayName")=="fow staging" for p in b.get("budgetFilter",{}).get("projects",[]))' <<<"$BJ")" = "True" ] || problem "budget does not cover project $P"
PV="$(gcloud iam workload-identity-pools providers describe github --location global --workload-identity-pool github --format=json)"
[ "$(json 'd.get("state")' <<<"$PV")" = "ACTIVE" ] || problem "GitHub trust is not active"
[ "$(json 'd.get("attributeCondition")' <<<"$PV")" = "$COND" ] || problem "GitHub trust does not match $GITHUB_REPO main"
[ "$(json 'd.get("oidc",{}).get("issuerUri")' <<<"$PV")" = "$ISSUER" ] || problem "GitHub trust has the wrong issuer"
[ "$(gcloud iam service-accounts get-iam-policy "$DP" --format=json | json 'sorted(m for b in d.get("bindings",[]) if b["role"]=="roles/iam.workloadIdentityUser" for m in b["members"]) == ["'"$PRINCIPAL"'"]')" = "True" ] || problem "deployer trust is not limited to $GITHUB_REPO"
[ "$(gcloud projects get-iam-policy "$P" --format=json | json '"serviceAccount:'"$DP"'" in [m for b in d.get("bindings",[]) if b["role"]=="roles/run.developer" for m in b["members"]]')" = "True" ] || problem "deployer permission missing"

echo
echo "=================================================================="
if [ ${#FAILS[@]} -eq 0 ]; then
  echo " ALL CHECKS PASSED. Send this ONE line to Claude (no secrets in it):"
  echo
  echo "   STAGING-READY project=$P number=$NUM repo=$GITHUB_REPO quota=$QUOTA publisher=$PUB"
else
  echo " NOT READY. ${#FAILS[@]} check(s) failed. Run the block again; if it still fails, send this screen to Claude:"
  printf '   - %s\n' "${FAILS[@]}"
fi
echo "=================================================================="
