# Scale-to-zero harness (Option A verification)

Re-runs the cloud checks in TESTING.md ("Cloud (Option A) verification") on one computer, with stand-ins:
the real `deploy/cloudflare/worker.mjs` (in Node, `front.mjs`) → the production image (1 CPU / 512 MiB, read-only
filesystem, secrets file mounted) → an S3 server (for R2), local PostgreSQL (for Neon) and an SMTP sink (for Resend).
Before **every** check the container is destroyed and all database connections are killed.

Uses only throwaway test values and a **copy** of the local dev database (`fow_cloud`). Never point it at production.

```
# one-time
npm install --no-save smtp-server@3 mailparser@3
docker build --target runner -t fow-app:latest .
docker run -d --name s3emu -p 9100:9100 --entrypoint rclone rclone/rclone:1.76 \
  serve s3 --addr :9100 --auth-key testkey,testsecret0000000000 /data
# rclone (for seeding the bucket) must be on PATH; the local dev database "fow" must be migrated and seeded

bash tests/cloud/setup.sh        # creates fow_cloud, seeds the bucket, writes test-results/cloud/app.env, starts sink + front
node tests/cloud/harness.cjs     # all checks; or one of: lock | booking | files | webhook | cron | mail | e2e
```

Results: `test-results/cloud/results.jsonl` (git-ignored). Exit code 0 means every check passed.

## Remote-preview (tunnel + password gate) check
`tunnel.config.ts` runs the normal E2E suite through an https "tunnel" hostname behind the preview password gate,
as an outside reviewer would. Start the preview with `PREVIEW_ACCESS_PASSWORD=...` and a local https stand-in on
127.0.0.1:443 that forwards to the app with the original Host and `X-Forwarded-Proto: https`. Save a storage state that
holds the gate cookie, then run:
`TUNNEL_STATE=state.json E2E_BASE_URL=https://abc-def.trycloudflare.com npx playwright test -c tests/cloud/tunnel.config.ts`
(See docs/REMOTE-PREVIEW.md "How it was verified".)
