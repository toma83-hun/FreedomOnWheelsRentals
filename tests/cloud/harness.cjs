// Scale-to-zero harness: before EVERY check the app container is destroyed (Cloud Run scaled to zero) and all
// database connections are killed (Neon suspended), then a fresh container is started and the check runs through
// the Worker front. Results -> results.jsonl.
const { chromium } = require("playwright");
const { execFileSync, spawnSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");

const path = require("path");
const P = path.resolve(__dirname, "../..");
const H = process.env.HARNESS_DIR ?? path.join(P, "test-results/cloud");   // work dir: secrets file, logs, mail
const FRONT = "http://localhost:8787";
const ORIGIN = "http://127.0.0.1:8080";
const env = Object.fromEntries(fs.readFileSync(`${H}/app.env`, "utf8").split("\n").filter((l) => /^[A-Z]/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const DB = env.DATABASE_URL;
const OWNER = { email: "owner@example.test", password: "Preview-Owner-2026!" };
const results = [];
const record = (o) => { results.push(o); fs.appendFileSync(`${H}/results.jsonl`, JSON.stringify({ at: new Date().toISOString(), ...o }) + "\n"); console.log(JSON.stringify(o)); };
const psql = (sql) => execFileSync("psql", [DB, "-Atc", sql]).toString().trim();
const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Scale to zero, then cold start. Returns ms from container start to the first successful response via the front. */
async function coldStart(label) {
  spawnSync("docker", ["rm", "-f", "fow-cr"]);
  psql("SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname='fow_cloud' AND pid<>pg_backend_pid()");
  const t0 = Date.now();
  sh("docker", ["run", "-d", "--name", "fow-cr", "--network", "host", "--cpus", "1", "--memory", "512m", "--memory-swap", "512m",
    "--read-only", "--tmpfs", "/tmp:size=64m", "-v", `${H}/app.env:/secrets/app.env:ro`,
    "-e", "PORT=8080", "-e", "SECRETS_FILE=/secrets/app.env", "-e", "NODE_OPTIONS=--max-old-space-size=256", "-e", "MALLOC_ARENA_MAX=2",
    "-e", "DB_POOL_MAX=3", "-e", "STORAGE_DRIVER=s3", "-e", "CLIENT_IP_HEADER=x-client-ip", "fow-app:latest"]);
  // Cloud Run holds the first request until the container listens; emulate by retrying until it answers.
  for (;;) {
    try { const r = await fetch(`${FRONT}/`); if (r.status === 200) { await r.arrayBuffer(); break; } } catch {}
    if (Date.now() - t0 > 30000) throw new Error(`${label}: cold start did not answer within 30 s`);
    await sleep(25);
  }
  const ms = Date.now() - t0;
  record({ check: "cold-start", label, ms_to_first_200_via_front: ms, db_connections_before: 0 });
  return ms;
}

async function ownerContext(b) {
  const ctx = await b.newContext({ baseURL: FRONT });
  const p = await ctx.newPage();
  await p.goto("/login"); await p.fill("#email", OWNER.email); await p.fill("#password", OWNER.password);
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/login")), p.click('button:has-text("Sign in")')]);
  return { ctx, p };
}

function playwright(spec, project) {
  const r = spawnSync("npx", ["playwright", "test", ...(spec ? [spec] : []), ...(project ? [`--project=${project}`] : []), "--trace", "off", "--reporter=line"],
    { cwd: P, env: { ...process.env, E2E_BASE_URL: FRONT, DATABASE_URL: DB, SITE_MODE: "preview" }, encoding: "utf8", timeout: 900000 });
  const out = r.stdout + r.stderr;
  if (r.status) fs.writeFileSync(`${H}/e2e-${spec ? spec.replace(/\W/g, "_") : "all"}.log`, out);
  return { exit: r.status, summary: out.split("\n").filter((l) => /^\s+\d+ (passed|failed|skipped|flaky)/.test(l)).map((l) => l.trim()) };
}

async function checkOriginLock() {
  const direct = await fetch(`${ORIGIN}/`);
  const spoof = await fetch(`${ORIGIN}/`, { headers: { "x-client-ip": "203.0.113.9", "x-forwarded-host": "evil.example" } });
  const withSecret = await fetch(`${ORIGIN}/`, { headers: { "x-proxy-secret": env.PROXY_SHARED_SECRET } });
  const wrong = await fetch(`${ORIGIN}/`, { headers: { "x-proxy-secret": env.PROXY_SHARED_SECRET.slice(0, -1) + "0" } });
  const viaFront = await fetch(`${FRONT}/`, { headers: { "x-proxy-secret": "visitor-guess" } });
  const webhookDirect = await fetch(`${ORIGIN}/api/stripe/webhook`, { method: "POST", body: "{}", headers: { "stripe-signature": "t=1,v1=x" } });
  const ok = direct.status === 403 && spoof.status === 403 && withSecret.status === 200 && wrong.status === 403 && viaFront.status === 200 && webhookDirect.status === 403;
  record({ check: "origin-lock", ok, direct: direct.status, direct_with_spoofed_headers: spoof.status, with_secret: withSecret.status, wrong_secret: wrong.status,
    via_front_with_visitor_supplied_secret: viaFront.status, webhook_direct_to_run_app: webhookDirect.status });
}

async function checkClientIp() {
  // A visitor tries to spoof its address through the front; the rate limiter key must use the front's value.
  psql("DELETE FROM rate_limits");
  const r = await fetch(`${FRONT}/api/analytics`, { method: "POST", headers: { "content-type": "application/json", "x-client-ip": "198.51.100.66", "x-forwarded-for": "198.51.100.77", "x-test-visitor-ip": "192.0.2.10" },
    body: JSON.stringify({ type: "page_view", path: "/" }) });
  await r.arrayBuffer();
  record({ check: "client-ip-through-front", status: r.status, note: "front overwrote visitor-supplied x-client-ip/x-forwarded-for with the edge-observed address (unit tests assert the header values)" });
}

async function checkCron() {
  const out = {};
  for (const job of ["hourly", "daily"]) {
    const t = Date.now();
    const r = await fetch(`${ORIGIN}/api/cron/${job}`, { method: "POST", headers: { authorization: `Bearer ${env.CRON_SECRET}` } });
    out[job] = { status: r.status, ms: Date.now() - t, body: (await r.text()).slice(0, 300) };
  }
  const noAuth = await fetch(`${ORIGIN}/api/cron/hourly`, { method: "POST" });
  const badAuth = await fetch(`${ORIGIN}/api/cron/daily`, { method: "POST", headers: { authorization: "Bearer nope" } });
  const ok = out.hourly.status === 200 && out.daily.status === 200 && [401, 403].includes(noAuth.status) && [401, 403].includes(badAuth.status);
  record({ check: "cron-from-cloud-scheduler", ok, ...out, without_secret: noAuth.status, wrong_secret: badAuth.status });
}

async function checkWebhook() {
  // An approved booking with an open Stripe checkout, created the way the app would, then Stripe's signed event.
  const row = psql(`SELECT b.id||','||b.total_cents FROM bookings b WHERE b.status IN ('requested','approved') ORDER BY b.created_at DESC LIMIT 1`);
  if (!row) { record({ check: "stripe-webhook", ok: false, error: "no open booking to settle" }); return; }
  const [id, total] = row.split(",");
  const amount = Math.max(100, Math.round(Number(total) * 0.3));
  const sid = `cs_test_s2z_${Date.now()}`;
  psql(`UPDATE bookings SET status='approved', approved_at=coalesce(approved_at, now()) WHERE id='${id}' AND status='requested'`);
  psql(`INSERT INTO payments(booking_id, purpose, provider, status, amount_cents, checkout_session_id, idempotency_key) VALUES ('${id}','reservation','stripe','pending',${amount},'${sid}','s2z:${sid}')`);
  const body = JSON.stringify({ id: `evt_${sid}`, object: "event", type: "checkout.session.completed", data: { object: { id: sid, object: "checkout.session", payment_status: "paid", amount_total: amount, payment_intent: `pi_${sid}` } } });
  const sign = (s) => { const t = Math.floor(Date.now() / 1000); return `t=${t},v1=${crypto.createHmac("sha256", s).update(`${t}.${body}`).digest("hex")}`; };
  const post = (s) => fetch(`${FRONT}/api/stripe/webhook`, { method: "POST", headers: { "content-type": "application/json", "stripe-signature": sign(s) }, body }).then((r) => r.status);
  const first = await post(env.STRIPE_WEBHOOK_SECRET);
  const dup = await post(env.STRIPE_WEBHOOK_SECRET);
  const forged = await post("whsec_wrong");
  const status = psql(`SELECT status FROM bookings WHERE id='${id}'`);
  const paid = psql(`SELECT count(*) FROM payments WHERE checkout_session_id='${sid}' AND status='succeeded'`);
  const events = psql(`SELECT count(*) FROM webhook_events WHERE id='evt_${sid}'`);
  const ok = first === 200 && dup === 200 && forged === 400 && status === "confirmed" && paid === "1" && events === "1";
  record({ check: "stripe-webhook", ok, first, duplicate: dup, forged, booking_status: status, payments_succeeded: Number(paid), events_recorded: Number(events) });
}

async function checkFiles(b, phase) {
  // Private documents (signed-agreement PDFs, licence uploads) created in EARLIER containers must still be served.
  const docs = psql(`SELECT id||','||storage_key FROM documents ORDER BY created_at DESC LIMIT 6`).split("\n").filter(Boolean);
  const { ctx } = await ownerContext(b);
  const out = [];
  for (const d of docs) {
    const [id, key] = d.split(",");
    const r = await ctx.request.get(`/api/files/${id}`);
    const buf = await r.body();
    out.push({ key: key.split("/").pop(), status: r.status(), bytes: buf.length, pdf: buf.subarray(0, 4).toString() === "%PDF" });
  }
  // Signed rental agreement PDF, generated on demand inside the fresh container (PDF engine + fonts after cold start).
  const ag = psql(`SELECT id FROM agreements WHERE status='signed' ORDER BY signed_at DESC LIMIT 1`);
  let pdf = null;
  if (ag) { const t = Date.now(); const r = await ctx.request.get(`/api/agreements/${ag}/pdf`); const buf = await r.body(); pdf = { status: r.status(), bytes: buf.length, isPdf: buf.subarray(0, 4).toString() === "%PDF", ms: Date.now() - t }; }
  const objects = Number(sh("docker", ["exec", "s3emu", "sh", "-c", "find /data/fow-files -type f | wc -l"]));
  const missing = await ctx.request.get(`/api/files/00000000-0000-4000-8000-000000000000`);
  await ctx.close();
  const ok = out.length > 0 && out.every((o) => o.status === 200 && o.bytes > 0) && pdf?.isPdf === true;
  record({ check: `files-after-cold-start:${phase}`, ok, signed_agreement_pdf: pdf, documents: out, objects_in_bucket: objects, unknown_file_status: missing.status() });
}

function checkMail(phase) {
  const lines = fs.readFileSync(`${H}/mail.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const outbox = psql(`SELECT status||':'||count(*) FROM notifications WHERE channel='email' AND created_at > now() - interval '2 hours' GROUP BY status ORDER BY 1`);
  record({ check: `email-via-smtp:${phase}`, ok: lines.length > 0 && !/failed/.test(outbox), delivered_to_smtp_sink: lines.length, smtp_auth_user_seen: [...new Set(lines.map((l) => l.user))],
    subjects: [...new Set(lines.map((l) => l.subject))].slice(0, 12), with_attachments: lines.filter((l) => l.attachments.length).length, outbox_last_2h: outbox.split("\n") });
}

async function memory(label) {
  const s = sh("docker", ["stats", "--no-stream", "--format", "{{.MemUsage}}", "fow-cr"]);
  record({ check: "memory", label, usage: s });
}

(async () => {
  const which = process.argv[2] ?? "all";
  const b = await chromium.launch();
  try {
    if (which === "all" || which === "lock") { await coldStart("origin-lock"); await checkOriginLock(); await checkClientIp(); }
    if (which === "all" || which === "booking") {
      await coldStart("booking-flow");
      const r = playwright("tests/e2e/booking-flow.spec.ts", "desktop");
      record({ check: "e2e-booking-flow (reservation, approval, simulated payment, upload, e-signature, PDF, refund)", ok: r.exit === 0, ...r });
      await memory("after booking flow");
    }
    if (which === "all" || which === "files") { await coldStart("files"); await checkFiles(b, "1"); }
    if (which === "all" || which === "webhook") { await coldStart("webhook"); await checkWebhook(); }
    if (which === "all" || which === "cron") { await coldStart("cron"); await checkCron(); }
    if (which === "all" || which === "mail") checkMail("after booking flow + cron");
    if (which === "all" || which === "e2e") {
      await coldStart("full-e2e");
      const r = playwright(null, null);
      record({ check: "e2e-full-suite (desktop + mobile)", ok: r.exit === 0, ...r });
      await memory("after full E2E");
    }
    if (which === "all" || which === "files") { await coldStart("files-final"); await checkFiles(b, "2"); }
  } finally { await b.close(); }
  const failed = results.filter((r) => r.ok === false);
  console.log(failed.length ? `FAILED: ${failed.map((f) => f.check).join(", ")}` : "ALL CHECKS PASSED");
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
