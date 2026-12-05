import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { overBudget, parsePush, withoutPublicAccess, createServer, messageSource } from "../../scripts/budget-guard.mjs";

const push = (o: unknown) => JSON.stringify({ message: { data: Buffer.from(JSON.stringify(o)).toString("base64") } });

describe("budget guard decisions", () => {
  it("locks only when cost reaches the budget", () => {
    expect(overBudget({ costAmount: 0.4, budgetAmount: 2 })).toBe(false);
    expect(overBudget({ costAmount: 2, budgetAmount: 2 })).toBe(true);
    expect(overBudget({ costAmount: 9.1, budgetAmount: 2 })).toBe(true);
    expect(overBudget({ costAmount: "x", budgetAmount: 2 })).toBe(false);
    expect(overBudget({ costAmount: 5, budgetAmount: 0 })).toBe(false);
    expect(overBudget(null)).toBe(false);
  });
  it("parses Pub/Sub pushes and ignores junk", () => {
    expect(parsePush(push({ costAmount: 1, budgetAmount: 2 }))).toEqual({ costAmount: 1, budgetAmount: 2 });
    expect(parsePush("not json")).toBeNull();
    expect(parsePush(JSON.stringify({ message: {} }))).toBeNull();
  });
  it("tells genuine Cloud Billing messages from drills", () => {
    const m = (attributes: Record<string, string>) => JSON.stringify({ message: { data: "e30=", attributes } });
    expect(messageSource(m({ billingAccountId: "000000-AAAAAA-BBBBBB", budgetId: "b1", schemaVersion: "1.0" }))).toBe("cloud-billing");
    expect(messageSource(m({ drill: "true" }))).toBe("drill");
    expect(messageSource(m({}))).toBe("unknown");
    expect(messageSource("junk")).toBe("unknown");
  });
  it("removes only public invokers", () => {
    const { policy, changed } = withoutPublicAccess({ etag: "e1", bindings: [
      { role: "roles/run.invoker", members: ["allUsers", "serviceAccount:x@y"] },
      { role: "roles/run.admin", members: ["serviceAccount:guard@y"] },
    ] });
    expect(changed).toBe(true);
    expect(policy.etag).toBe("e1");
    expect(policy.bindings).toEqual([
      { role: "roles/run.invoker", members: ["serviceAccount:x@y"] },
      { role: "roles/run.admin", members: ["serviceAccount:guard@y"] },
    ]);
    expect(withoutPublicAccess(policy).changed).toBe(false);
  });
});

describe("budget guard end to end (fake metadata server and Cloud Run API)", () => {
  let fake: http.Server, guard: http.Server, guardUrl = "";
  let policy: { etag: string; bindings: { role: string; members: string[] }[] };
  const calls: string[] = [];
  beforeAll(async () => {
    fake = http.createServer((req, res) => {
      calls.push(`${req.method} ${req.url}`);
      if (req.url?.startsWith("/computeMetadata/")) {
        expect(req.headers["metadata-flavor"]).toBe("Google");
        res.end(JSON.stringify({ access_token: "tok" })); return;
      }
      expect(req.headers.authorization).toBe("Bearer tok");
      if (req.url?.endsWith(":getIamPolicy")) { res.end(JSON.stringify(policy)); return; }
      let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { policy = JSON.parse(b).policy; res.end(JSON.stringify(policy)); });
    });
    await new Promise<void>((r) => fake.listen(0, r));
    const f = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    Object.assign(process.env, { METADATA_URL: f, RUN_API: f, GCP_PROJECT: "fow-staging-test", GCP_REGION: "us-west1", TARGET_SERVICE: "fow" });
    guard = createServer();
    await new Promise<void>((r) => guard.listen(0, r));
    guardUrl = `http://127.0.0.1:${(guard.address() as AddressInfo).port}/`;
  });
  afterAll(() => { fake.close(); guard.close(); });

  it("does nothing under budget, locks the site at budget, and is idempotent", async () => {
    policy = { etag: "e1", bindings: [{ role: "roles/run.invoker", members: ["allUsers"] }] };
    expect((await fetch(guardUrl, { method: "POST", body: push({ costAmount: 0.3, budgetAmount: 2 }) })).status).toBe(204);
    expect(calls).toHaveLength(0);

    expect((await fetch(guardUrl, { method: "POST", body: push({ costAmount: 2.5, budgetAmount: 2, currencyCode: "USD" }) })).status).toBe(204);
    expect(calls).toEqual([
      "GET /computeMetadata/v1/instance/service-accounts/default/token",
      "GET /v2/projects/fow-staging-test/locations/us-west1/services/fow:getIamPolicy",
      "POST /v2/projects/fow-staging-test/locations/us-west1/services/fow:setIamPolicy",
    ]);
    expect(policy).toEqual({ etag: "e1", bindings: [] });

    const before = calls.length;
    expect((await fetch(guardUrl, { method: "POST", body: push({ costAmount: 3, budgetAmount: 2 }) })).status).toBe(204);
    expect(calls.slice(before).some((c) => c.includes("setIamPolicy"))).toBe(false);
  });
});
