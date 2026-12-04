#!/bin/sh
# Build the production images on THIS computer (not on the small server) and copy them to the server
# over SSH. No container registry or paid service is needed.
#
#   scripts/ship-images.sh deploy@your-server            # build + ship fow-app and fow-cron
#   INCLUDE_TOOLS=1 scripts/ship-images.sh deploy@server  # also ship the ~2 GB tools image (first install only)
#
# On the server afterwards:
#   docker compose run --rm app node scripts/migrate.mjs && docker compose up -d
# Rollback: every build is also tagged with the Git commit, e.g. FOW_APP_IMAGE=fow-app:3f2c1ab docker compose up -d app
#
# Requirements here: Docker with buildx, Git, SSH access to the server. The server needs Docker only.
set -eu
HOST="${1:?usage: scripts/ship-images.sh user@server}"
cd "$(dirname "$0")/.."
REV="$(git rev-parse --short HEAD)"
if [ -n "$(git status --porcelain)" ]; then REV="$REV-dirty"; echo "warning: uncommitted changes are included in this build ($REV)"; fi
PLATFORM="${PLATFORM:-linux/amd64}"   # most small cloud servers; use linux/arm64 for ARM servers

TARGETS="runner:fow-app cron:fow-cron"
[ "${INCLUDE_TOOLS:-}" = "1" ] && TARGETS="$TARGETS tools:fow-tools"

IMAGES=""
for t in $TARGETS; do
  target="${t%%:*}"; name="${t##*:}"
  echo "building $name ($target) for $PLATFORM ..."
  docker buildx build --platform "$PLATFORM" --target "$target" -t "$name:latest" -t "$name:$REV" --load .
  IMAGES="$IMAGES $name:latest $name:$REV"
done

echo "copying images to $HOST (compressed) ..."
# shellcheck disable=SC2086
docker save $IMAGES | gzip -1 | ssh "$HOST" 'gunzip | docker load'
echo "done: images tagged latest and $REV are on $HOST"
echo "next, on the server: docker compose run --rm app node scripts/migrate.mjs && docker compose up -d"
echo "free disk space later with: docker image prune -f   (keeps images still in use)"
