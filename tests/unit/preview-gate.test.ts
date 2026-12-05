/** Remote-preview password gate (src/proxy.ts + src/lib/preview-gate.ts). */
import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { GATE_COOKIE, gateToken, safeNext } from "@/lib/preview-gate";

// As a quick tunnel delivers it: plain http to the app, original host kept, X-Forwarded-Proto https.
const req = (path: string, init: { method?: string; cookie?: string } = {}) =>
  new NextRequest(`http://abc-def.trycloudflare.com${path}`, { method: init.method ?? "GET",
    headers: { host: "abc-def.trycloudflare.com", "x-forwarded-proto": "https", ...(init.cookie ? { cookie: init.cookie } : {}) } });
const passed = (r: Response) => r.headers.get("x-middleware-next") === "1";

describe("remote preview password gate", () => {
  afterEach(() => { delete process.env.PREVIEW_ACCESS_PASSWORD; delete process.env.PROXY_SHARED_SECRET; });

  it("does nothing when no preview password is configured (normal site, VPS, Cloud Run)", () => {
    expect(passed(proxy(req("/admin")))).toBe(true);
  });

  it("sends visitors without the gate cookie to the password page, keeping where they wanted to go", () => {
    process.env.PREVIEW_ACCESS_PASSWORD = "test-preview-pass";
    const r = proxy(req("/rvs/fortis?start=2027-01-01"));
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe("https://abc-def.trycloudflare.com/preview-access?next=%2Frvs%2Ffortis%3Fstart%3D2027-01-01");
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(proxy(req("/_next/static/chunks/a.js")).status).toBe(303);          // assets too
    expect(proxy(req("/api/quote", { method: "POST" })).status).toBe(401);      // non-GET: plain 401
    expect(proxy(req("/robots.txt")).status).toBe(303);                         // crawlers see nothing
  });

  it("lets the password page through and accepts only the correct gate cookie", () => {
    process.env.PREVIEW_ACCESS_PASSWORD = "test-preview-pass";
    expect(passed(proxy(req("/preview-access")))).toBe(true);
    expect(proxy(req("/", { cookie: `${GATE_COOKIE}=${gateToken("wrong-pass")}` })).status).toBe(303);
    const ok = proxy(req("/admin", { cookie: `${GATE_COOKIE}=${gateToken("test-preview-pass")}` }));
    expect(passed(ok)).toBe(true);
    expect(ok.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    // A new password (new preview session) invalidates old cookies.
    process.env.PREVIEW_ACCESS_PASSWORD = "next-session-pass";
    expect(proxy(req("/", { cookie: `${GATE_COOKIE}=${gateToken("test-preview-pass")}` })).status).toBe(303);
  });

  it("keeps the origin lock in front of the gate", () => {
    process.env.PROXY_SHARED_SECRET = "s3cr3t"; process.env.PREVIEW_ACCESS_PASSWORD = "p";
    expect(proxy(req("/preview-access")).status).toBe(403);
  });

  it("only redirects to same-site paths after login", () => {
    expect(safeNext("/account?x=1")).toBe("/account?x=1");
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil.example", "", null]) expect(safeNext(bad)).toBe("/");
  });
});

describe("preview gate with a hashed password (rotation without storing the password)", () => {
  afterEach(() => { delete process.env.PREVIEW_ACCESS_HASH; delete process.env.PREVIEW_ACCESS_PASSWORD; });

  it("accepts only the right password, and the hash wins over a plain password", async () => {
    const { hashGatePassword, checkGatePassword, gatePassword } = await import("@/lib/preview-gate");
    const h = hashGatePassword("New-Rotated-Pass-42");
    expect(h).toMatch(/^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$/);
    process.env.PREVIEW_ACCESS_PASSWORD = "old-password-123";
    process.env.PREVIEW_ACCESS_HASH = h;
    expect(gatePassword()).toBe(h);
    expect(checkGatePassword("New-Rotated-Pass-42")).toBe(true);
    expect(checkGatePassword("old-password-123")).toBe(false);
    expect(checkGatePassword("")).toBe(false);
  });

  it("gates requests when only the hash is set, and the cookie is bound to the hash", async () => {
    const { hashGatePassword } = await import("@/lib/preview-gate");
    const h = hashGatePassword("New-Rotated-Pass-42");
    process.env.PREVIEW_ACCESS_HASH = h;
    expect(proxy(req("/admin")).status).toBe(303);
    expect(passed(proxy(req("/admin", { cookie: `${GATE_COOKIE}=${gateToken(h)}` })))).toBe(true);
    process.env.PREVIEW_ACCESS_HASH = hashGatePassword("Another-Pass-77");   // rotation invalidates old cookies
    expect(proxy(req("/admin", { cookie: `${GATE_COOKIE}=${gateToken(h)}` })).status).toBe(303);
  });
});
