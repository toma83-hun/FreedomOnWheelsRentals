#!/usr/bin/env bash
# FreedomOnWheels on Google Cloud Run: setup and deployment. NOTHING here runs automatically.
# Run it yourself only after the owner approves deployment. See docs/CLOUD-DEPLOYMENT.md for the full runbook.
#
#   deploy/cloudrun/deploy.sh setup      one-time: APIs, image repository + cleanup policy, service accounts
#   deploy/cloudrun/deploy.sh secrets    create/replace the ONE secret holding all app secrets (from a local file)
#   deploy/cloudrun/deploy.sh deploy     build the image on THIS computer, push it, deploy the service
#   deploy/cloudrun/deploy.sh migrate    apply database migrations to Neon (runs locally, in the app image)
#   deploy/cloudrun/deploy.sh schedule   create/update the 2 Cloud Scheduler jobs (hourly, daily)
#   deploy/cloudrun/deploy.sh status     show the service URL and the cost-relevant settings
#   deploy/cloudrun/deploy.sh budget     create the $1 budget with e-mail alerts (needs BILLING_ACCOUNT)
#   deploy/cloudrun/deploy.sh lockdown   EMERGENCY: stop all public traffic (Google rejects requests before they reach
#                                        the container, so nothing more is billed for compute); data is untouched
#   deploy/cloudrun/deploy.sh unlock     reopen the site after a lockdown
#
# Cost guard rails baked in (do not loosen without reading docs/CLOUD-DEPLOYMENT.md "Spending protection"):
#   max 1 instance, scale to zero, request-based billing (CPU only while handling requests), 512 MiB, no CPU boost,
#   one Secret Manager secret, image cleanup policy (keep 2), 2 scheduler jobs (3 are free per billing account).
set -euo pipefail

PROJECT="${GCP_PROJECT:?set GCP_PROJECT (your Google Cloud project id)}"
REGION="${GCP_REGION:-us-west1}"          # Oregon: closest low-cost (tier 1) region to California
SERVICE="${SERVICE:-fow}"
REPO="${AR_REPO:-fow}"
SECRET="${SECRET_NAME:-fow-app-env}"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/${REPO}/app"
RUNTIME_SA="fow-runtime@${PROJECT}.iam.gserviceaccount.com"
cd "$(dirname "$0")/../.."
g() { gcloud --project "$PROJECT" "$@"; }

case "${1:-}" in
setup)
  g services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com cloudscheduler.googleapis.com
  g artifacts repositories describe "$REPO" --location "$REGION" >/dev/null 2>&1 || \
    g artifacts repositories create "$REPO" --repository-format docker --location "$REGION" --description "FreedomOnWheels images"
  # Keep storage under the 0.5 GB free allowance: keep the 2 newest images, delete the rest.
  g artifacts repositories set-cleanup-policies "$REPO" --location "$REGION" --policy deploy/cloudrun/ar-cleanup-policy.json --no-dry-run
  g iam service-accounts describe "$RUNTIME_SA" >/dev/null 2>&1 || \
    g iam service-accounts create fow-runtime --display-name "FreedomOnWheels app (least privilege)"
  echo "setup done. Next: deploy/cloudrun/deploy.sh secrets <file>"
  ;;
secrets)
  FILE="${2:?usage: deploy.sh secrets path/to/cloud.env   (never commit this file)}"
  [ -f "$FILE" ] || { echo "no such file: $FILE"; exit 1; }
  if g secrets describe "$SECRET" >/dev/null 2>&1; then
    g secrets versions add "$SECRET" --data-file "$FILE"
    # Only the newest version stays enabled: the free tier covers 6 active versions.
    for v in $(g secrets versions list "$SECRET" --filter "state=ENABLED" --format "value(name)" --sort-by "~createTime" | tail -n +2); do
      g secrets versions disable "$v" --secret "$SECRET" --quiet
    done
  else
    g secrets create "$SECRET" --replication-policy automatic --data-file "$FILE"
  fi
  g secrets add-iam-policy-binding "$SECRET" --member "serviceAccount:${RUNTIME_SA}" --role roles/secretmanager.secretAccessor >/dev/null
  echo "secret $SECRET updated. Redeploy to pick it up: deploy/cloudrun/deploy.sh deploy"
  ;;
deploy)
  REV="$(git rev-parse --short HEAD)"; [ -z "$(git status --porcelain)" ] || REV="$REV-dirty"
  gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet
  docker buildx build --platform linux/amd64 --target runner -t "$IMAGE:$REV" -t "$IMAGE:latest" --push .
  g run deploy "$SERVICE" --region "$REGION" --image "$IMAGE:$REV" \
    --service-account "$RUNTIME_SA" \
    --allow-unauthenticated \
    --min-instances 0 --max-instances 1 \
    --concurrency 40 --cpu 1 --memory 512Mi --timeout 60 \
    --cpu-throttling --no-cpu-boost \
    --execution-environment gen2 \
    --set-secrets "/secrets/app.env=${SECRET}:latest" \
    --set-env-vars "SECRETS_FILE=/secrets/app.env,NODE_OPTIONS=--max-old-space-size=256,MALLOC_ARENA_MAX=2,DB_POOL_MAX=3,STORAGE_DRIVER=s3,CLIENT_IP_HEADER=x-client-ip"
  echo "deployed $IMAGE:$REV"
  ;;
migrate)
  # Runs on THIS computer inside the same image, against the Neon connection string in the secrets file.
  FILE="${2:?usage: deploy.sh migrate path/to/cloud.env}"
  # --user: run as YOUR user id so a private (chmod 600) secrets file stays readable inside the container.
  docker run --rm --user "$(id -u):$(id -g)" -v "$(realpath "$FILE"):/secrets/app.env:ro" -e SECRETS_FILE=/secrets/app.env "$IMAGE:latest" node scripts/migrate.mjs
  ;;
schedule)
  URL="$(g run services describe "$SERVICE" --region "$REGION" --format 'value(status.url)')"
  CRON_SECRET="${CRON_SECRET:?export CRON_SECRET (same value as in the secrets file)}"
  for job in hourly daily; do
    if [ "$job" = hourly ]; then SCHED="7 * * * *"; else SCHED="17 16 * * *"; fi   # daily ~08:17-09:17 Pacific
    ARGS=(--location "$REGION" --schedule "$SCHED" --time-zone "Etc/UTC" --uri "$URL/api/cron/$job" --http-method POST
          --headers "Authorization=Bearer ${CRON_SECRET}" --attempt-deadline 60s --max-retry-attempts 3)
    if g scheduler jobs describe "fow-$job" --location "$REGION" >/dev/null 2>&1; then g scheduler jobs update http "fow-$job" "${ARGS[@]}"
    else g scheduler jobs create http "fow-$job" "${ARGS[@]}"; fi
  done
  echo "scheduler: fow-hourly, fow-daily -> $URL/api/cron/{hourly,daily}"
  ;;
status)
  g run services describe "$SERVICE" --region "$REGION" \
    --format 'yaml(status.url,spec.template.metadata.annotations,spec.template.spec.containerConcurrency,spec.template.spec.containers[0].resources)'
  ;;
budget)
  # Budgets are free. They ALERT (e-mail to billing admins); they do not stop spending by themselves.
  # See docs/CLOUD-DEPLOYMENT.md "Spending protection" for the spend cap and the lockdown kill switch.
  BA="${BILLING_ACCOUNT:?export BILLING_ACCOUNT (format 000000-000000-000000)}"
  gcloud billing budgets create --billing-account "$BA" --display-name "fow: anything above \$0" \
    --budget-amount 1USD --filter-projects "projects/${PROJECT}" \
    --threshold-rule percent=0.5 --threshold-rule percent=1.0 --threshold-rule percent=5.0 \
    --threshold-rule percent=1.0,basis=forecasted-spend
  echo "budget created: e-mails at \$0.50, \$1, \$5 actual and \$1 forecast"
  ;;
lockdown)
  g run services remove-iam-policy-binding "$SERVICE" --region "$REGION" --member allUsers --role roles/run.invoker
  echo "LOCKED DOWN: the public site and the domain now return 403 from Google; cron jobs also stop. Undo: deploy.sh unlock"
  ;;
unlock)
  g run services add-iam-policy-binding "$SERVICE" --region "$REGION" --member allUsers --role roles/run.invoker
  echo "unlocked: public traffic allowed again"
  ;;
*) sed -n '2,19p' "$0"; exit 1 ;;
esac
