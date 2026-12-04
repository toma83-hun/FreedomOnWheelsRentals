/**
 * Edge behaviour for the Cloud Run deployment: trusted client IP, and the Cloudflare Worker front
 * (deploy/cloudflare/worker.mjs) exercised against a local stand-in for the Cloud Run origin.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { resolveClientIp, publicHost } from "@/lib/client-ip";
import worker from "../../deploy/cloudflare/worker.mjs";

const H = (o: Record<string, string>) => new Headers(o);

describe("resolveClientIp", () => {
  it("VPS behind Caddy (single X-Forwarded-For entry) is unchanged", () => {
    expect(resolveClientIp(H({ "x-forwarded-for": "203.0.113.7" }), {})).toBe("203.0.113.7");
  });
  it("Cloud Run: ignores client-supplied leftmost entries (GFE appends the real address on the right)", () => {
    expect(resolveClientIp(H({ "x-forwarded-for": "1.1.1.1, 2.2.2.2, 203.0.113.7" }), {})).toBe("203.0.113.7");
  });
  it("TRUSTED_PROXY_HOPS skips known proxies on the right", () => {
    expect(resolveClientIp(H({ "x-forwarded-for": "9.9.9.9, 203.0.113.7, 10.0.0.1" }), { TRUSTED_PROXY_HOPS: "1" })).toBe("203.0.113.7");
    expect(resolveClientIp(H({ "x-forwarded-for": "203.0.113.7" }), { TRUSTED_PROXY_HOPS: "5" })).toBe("203.0.113.7");
  });
  it("CLIENT_IP_HEADER takes precedence and ignores X-Forwarded-For entirely", () => {
    const h = H({ "x-forwarded-for": "6.6.6.6", "x-client-ip": "198.51.100.4" });
    expect(resolveClientIp(h, { CLIENT_IP_HEADER: "x-client-ip" })).toBe("198.51.100.4");
    expect(resolveClientIp(H({ "x-forwarded-for": "6.6.6.6" }), { CLIENT_IP_HEADER: "x-client-ip" })).toBe("unknown");
  });
  it("normalises IPv6 and ports, rejects junk", () => {
    expect(resolveClientIp(H({ "x-forwarded-for": "2001:DB8::1" }), {})).toBe("2001:db8::1");
    expect(resolveClientIp(H({ "x-forwarded-for": "[2001:db8::2]:443" }), {})).toBe("2001:db8::2");
    expect(resolveClientIp(H({ "x-forwarded-for": "203.0.113.9:5555" }), {})).toBe("203.0.113.9");
    expect(resolveClientIp(H({ "x-forwarded-for": "<script>" }), {})).toBe("unknown");
    expect(resolveClientIp(H({}), {})).toBe("unknown");
  });
  it("publicHost prefers APP_URL over a proxy-internal Host header", () => {
    expect(publicHost(H({ host: "fow-abc-uw.a.run.app" }), { APP_URL: "https://www.example.com" })).toBe("www.example.com");
    expect(publicHost(H({ host: "localhost:3000" }), {})).toBe("localhost:3000");
  });
});

describe("Cloudflare Worker front (deploy/cloudflare/worker.mjs)", () => {
  let server: Server; let origin = "";
  const seen: { method: string; url: string; headers: Record<string, string | string[] | undefined>; body: string }[] = [];
  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        seen.push({ method: req.method!, url: req.url!, headers: req.headers, body: Buffer.concat(chunks).toString() });
        if (req.url === "/redirect-abs") { res.writeHead(303, { Location: `${origin}/account?x=1` }); return res.end(); }
        if (req.url === "/redirect-rel") { res.writeHead(307, { Location: "/login" }); return res.end(); }
        if (req.url === "/media/private-like") { res.writeHead(200, { "Cache-Control": "private, no-store", "Set-Cookie": "a=1; Path=/" }); return res.end("p"); }
        if (req.url?.startsWith("/media/") || req.url?.startsWith("/_next/static/")) {
          res.writeHead(200, { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" }); return res.end("img");
        }
        if (req.url === "/public-page") { res.writeHead(200, { "Cache-Control": "public, max-age=60" }); return res.end("page"); }
        res.writeHead(200, { "Content-Type": "text/plain", "Set-Cookie": ["fow_session=abc; HttpOnly; Secure; SameSite=Lax; Path=/", "other=1; Path=/"], "Cache-Control": "private, no-store" });
        res.end("origin-ok");
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => server.close());
  const env = () => ({ ORIGIN: origin, PROXY_SHARED_SECRET: "s3cr3t-proxy-value" });

  it("forwards to the origin with the secret, the real visitor IP and the public host; strips forged headers", async () => {
    const res = await worker.fetch(new Request("https://www.example.com/rvs/fortis?a=1", {
      headers: { "cf-connecting-ip": "198.51.100.23", "x-proxy-secret": "forged", "x-client-ip": "6.6.6.6", "x-forwarded-for": "6.6.6.6", cookie: "fow_session=abc" },
    }), env());
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("origin-ok");
    const r = seen.at(-1)!;
    expect(r.url).toBe("/rvs/fortis?a=1");
    expect(r.headers["x-proxy-secret"]).toBe("s3cr3t-proxy-value");
    expect(r.headers["x-client-ip"]).toBe("198.51.100.23");
    expect(r.headers["x-forwarded-host"]).toBe("www.example.com");
    expect(r.headers["x-forwarded-proto"]).toBe("https");
    expect(r.headers["x-forwarded-for"]).toBeUndefined();
    expect(r.headers.cookie).toBe("fow_session=abc");
    expect(r.headers.host).toBe(new URL(origin).host);
  });

  it("passes every Set-Cookie and cache header back unchanged", async () => {
    const res = await worker.fetch(new Request("https://www.example.com/"), env());
    expect(res.headers.getSetCookie()).toEqual(["fow_session=abc; HttpOnly; Secure; SameSite=Lax; Path=/", "other=1; Path=/"]);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("streams POST bodies (Server Actions, uploads, Stripe webhooks) byte-for-byte", async () => {
    const body = "x".repeat(2_000_000);
    await worker.fetch(new Request("https://www.example.com/api/stripe/webhook", { method: "POST", body, headers: { "stripe-signature": "t=1,v1=abc", "content-type": "application/json" } }), env());
    const r = seen.at(-1)!;
    expect(r.method).toBe("POST");
    expect(r.body.length).toBe(body.length);
    expect(r.headers["stripe-signature"]).toBe("t=1,v1=abc");
  });

  it("does not follow redirects, and rewrites run.app redirect targets to the public domain", async () => {
    const abs = await worker.fetch(new Request("https://www.example.com/redirect-abs"), env());
    expect(abs.status).toBe(303);
    expect(abs.headers.get("location")).toBe("https://www.example.com/account?x=1");
    const rel = await worker.fetch(new Request("https://www.example.com/redirect-rel"), env());
    expect(rel.status).toBe(307);
    expect(rel.headers.get("location")).toBe("/login");
  });

  it("edge-caches only immutable public assets (photos, build files), never pages, cookies or private data", async () => {
    const store = new Map<string, Response>();
    const fakeCache = { match: async (k: string) => store.get(k)?.clone(), put: async (k: string, r: Response) => { store.set(k, r); } };
    (globalThis as { caches?: unknown }).caches = { default: fakeCache };
    try {
      const count = () => seen.length;
      const n0 = count();
      const a = await worker.fetch(new Request("https://www.example.com/media/vehicles/x-640.webp"), env());
      expect(await a.text()).toBe("img");
      const b = await worker.fetch(new Request("https://www.example.com/media/vehicles/x-640.webp"), env());
      expect(await b.text()).toBe("img");
      expect(count() - n0).toBe(1);                                   // second view served by the edge, not the origin
      await worker.fetch(new Request("https://www.example.com/_next/static/chunks/a.js"), env());
      expect(store.has("https://www.example.com/_next/static/chunks/a.js")).toBe(true);
      // Not cached: pages (even if marked public), responses with cookies / private, requests with credentials or ranges.
      await worker.fetch(new Request("https://www.example.com/public-page"), env());
      await worker.fetch(new Request("https://www.example.com/media/private-like"), env());
      await worker.fetch(new Request("https://www.example.com/media/vehicles/y.webp", { headers: { authorization: "Bearer x" } }), env());
      await worker.fetch(new Request("https://www.example.com/media/vehicles/z.webp", { headers: { range: "bytes=0-1" } }), env());
      await worker.fetch(new Request("https://www.example.com/media/vehicles/w.webp", { method: "POST", body: "x" }), env());
      expect([...store.keys()].sort()).toEqual(["https://www.example.com/_next/static/chunks/a.js", "https://www.example.com/media/vehicles/x-640.webp"]);
    } finally { delete (globalThis as { caches?: unknown }).caches; }
  });

  it("refuses to run unconfigured (no accidental open proxy)", async () => {
    const res = await worker.fetch(new Request("https://www.example.com/"), { ORIGIN: origin });
    expect(res.status).toBe(500);
  });
});
