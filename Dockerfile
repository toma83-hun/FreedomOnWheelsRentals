# syntax=docker/dockerfile:1
# Multi-stage build. Build the images on your own computer or in CI, NOT on the small server
# (building needs ~2 GB RAM; running needs far less). See docs/HOSTING.md and scripts/ship-images.sh.
# Targets:
#   runner – production web app (Next.js standalone server) + database migrations
#   cron   – scheduled jobs and nightly backups (busybox crond, pg_dump 16, rclone for off-site copies)
#   tools  – full source + dev deps, for first-time seeding and maintenance scripts (not needed day to day)
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Set to "yes" ONLY by docker-compose.preview.yml (plain-http private preview). Never for a real deployment.
ARG PREVIEW_HTTP_BUILD=""
# The build needs no database or secrets: every data-driven page renders at request time.
RUN PREVIEW_HTTP_BUILD="$PREVIEW_HTTP_BUILD" npm run build

FROM deps AS tools
COPY . .
ENV NODE_ENV=production
CMD ["npm", "run", "db:migrate"]

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 STORAGE_DIR=/data/storage
RUN groupadd -r app && useradd -r -g app app && mkdir -p /data/storage && chown -R app:app /data
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
# Database migrations run from this same image: docker compose run --rm app node scripts/migrate.mjs
COPY --chown=app:app db/migrations ./db/migrations
COPY --chown=app:app scripts/migrate.mjs scripts/load-secrets.mjs scripts/start.mjs scripts/budget-guard.mjs ./scripts/
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/robots.txt').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# scripts/start.mjs = server.js plus optional SECRETS_FILE loading (one Secret Manager secret on Cloud Run).
CMD ["node", "scripts/start.mjs"]

# Scheduled jobs + backups. Everything is baked in: nothing is downloaded when the container starts,
# so a restart during a network or package-mirror outage cannot break hold expiry or backups.
FROM postgres:16-alpine AS cron
# Official static rclone binary, version pinned (no package download needed).
COPY --from=rclone/rclone:1.76 /usr/local/bin/rclone /usr/local/bin/rclone
COPY deploy/crontab /etc/crontabs/root
COPY deploy/cron-start.sh /deploy/cron-start.sh
COPY scripts/backup.sh scripts/restore.sh /scripts/
CMD ["sh", "/deploy/cron-start.sh"]
