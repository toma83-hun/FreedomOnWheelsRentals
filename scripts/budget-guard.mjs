/* Budget kill switch for the STAGING site (Cloud Run service "fow-guard", private).
 *
 * Google Cloud budgets only send alerts; they never stop spending. This small server receives the budget's
 * Pub/Sub messages (several per day, each with the month's cost so far). When cost >= the budget amount it removes
 * public access from the website service (the same as `deploy.sh lockdown`): Google then rejects every request
 * before it reaches the container, so compute and egress charges stop. Data is untouched. Undo in the console
 * (Cloud Run → fow → Security → Allow unauthenticated invocations) or with `deploy.sh unlock`.
 *
 * No dependencies: Node 22 fetch, the Cloud Run metadata server for a short-lived token, the Cloud Run Admin API v2.
 * Permissions: its service account holds roles/run.admin on the "fow" service ONLY.
 */
import http from "node:http";
import { pathToFileURL } from "node:url";

const env = (k, d) => process.env[k] ?? d;

/** True when the month's cost has reached the budget. Unknown or malformed messages never trigger a lockdown. */
export function overBudget(n) {
  const cost = Number(n?.costAmount), budget = Number(n?.budgetAmount);
  return Number.isFinite(cost) && Number.isFinite(budget) && budget > 0 && cost >= budget;
}

/** Decodes a Pub/Sub push body ({ message: { data: base64 JSON, attributes } }). Returns null when it is not a budget message. */
export function parsePush(body) {
  try {
    const data = JSON.parse(body)?.message?.data;
    if (!data) return null;
    return JSON.parse(Buffer.from(data, "base64").toString("utf8"));
  } catch { return null; }
}

/** Cloud Billing marks its messages with billingAccountId and budgetId attributes; lockdown drills carry drill=true. */
export function messageSource(body) {
  try {
    const a = JSON.parse(body)?.message?.attributes ?? {};
    if (a.drill === "true") return "drill";
    return a.budgetId && a.billingAccountId ? "cloud-billing" : "unknown";
  } catch { return "unknown"; }
}

/** Policy without public members on roles/run.invoker; `changed` is false when it was already locked. */
export function withoutPublicAccess(policy) {
  let changed = false;
  const bindings = (policy?.bindings ?? []).map((b) => {
    if (b.role !== "roles/run.invoker") return b;
    const members = (b.members ?? []).filter((m) => m !== "allUsers" && m !== "allAuthenticatedUsers");
    if (members.length !== (b.members ?? []).length) changed = true;
    return { ...b, members };
  }).filter((b) => b.members && b.members.length > 0);
  return { policy: { ...policy, bindings }, changed };
}

async function accessToken() {
  const r = await fetch(`${env("METADATA_URL", "http://metadata.google.internal")}/computeMetadata/v1/instance/service-accounts/default/token`,
    { headers: { "Metadata-Flavor": "Google" } });
  if (!r.ok) throw new Error(`metadata token: HTTP ${r.status}`);
  return (await r.json()).access_token;
}

export async function lockdown() {
  const project = env("GCP_PROJECT"), region = env("GCP_REGION"), service = env("TARGET_SERVICE", "fow");
  if (!project || !region) throw new Error("GCP_PROJECT and GCP_REGION are required");
  const base = `${env("RUN_API", "https://run.googleapis.com")}/v2/projects/${project}/locations/${region}/services/${service}`;
  const auth = { authorization: `Bearer ${await accessToken()}` };
  const g = await fetch(`${base}:getIamPolicy`, { headers: auth });
  if (!g.ok) throw new Error(`getIamPolicy: HTTP ${g.status}`);
  const { policy, changed } = withoutPublicAccess(await g.json());
  if (!changed) return "already locked";
  const s = await fetch(`${base}:setIamPolicy`, {
    method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ policy }),
  });
  if (!s.ok) throw new Error(`setIamPolicy: HTTP ${s.status}`);
  return "locked";
}

export function createServer() {
  return http.createServer((req, res) => {
    if (req.method !== "POST") { res.writeHead(200).end("budget guard"); return; }
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 64 * 1024) req.destroy(); });
    req.on("end", async () => {
      const n = parsePush(body);
      if (n) console.log(JSON.stringify({ severity: "INFO", message: "budget notification", source: messageSource(body),
        costAmount: n.costAmount, budgetAmount: n.budgetAmount, currencyCode: n.currencyCode }));
      if (!n || !overBudget(n)) { res.writeHead(204).end(); return; }   // acknowledged, nothing to do
      try {
        const result = await lockdown();
        console.log(JSON.stringify({ severity: "WARNING", message: `budget reached (${n.costAmount} of ${n.budgetAmount} ${n.currencyCode ?? ""}): ${result}` }));
        res.writeHead(204).end();
      } catch (e) {
        console.error(JSON.stringify({ severity: "ERROR", message: `lockdown failed: ${e.message}` }));
        res.writeHead(500).end();   // Pub/Sub retries
      }
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(env("PORT", 8080));
  createServer().listen(port, () => console.log(`budget guard listening on ${port}`));
}
