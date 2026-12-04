/**
 * FreedomOnWheels: custom-domain front for Google Cloud Run, on Cloudflare Workers (free plan).
 *
 * Why: Cloud Run's own domain mapping is preview-only and not recommended for production, and Google's load
 * balancer costs money. This Worker serves https://<your domain> and forwards each request to the service's
 * *.run.app address. Cloudflare issues the HTTPS certificate for free.
 *
 * What it adds to each forwarded request:
 *   X-Proxy-Secret   shared secret; the app rejects requests without it (origin lock, src/proxy.ts)
 *   X-Client-IP      the visitor's address as Cloudflare saw it (the app trusts it only with the secret)
 *   X-Forwarded-Host / X-Forwarded-Proto   so the app knows its public address (Server Action origin checks)
 * Anything a visitor sends in those headers is overwritten, never passed through.
 *
 * Free-plan limits: 100,000 requests/day, then requests fail until 00:00 UTC. Nothing is charged.
 * This daily cap also caps how much traffic can reach (and be billed by) Cloud Run through the domain.
 *
 * Edge cache (cost protection): photos (/media/*) and build assets (/_next/static/*) are immutable. They are kept
 * in Cloudflare's free cache after the first request, so repeat views do not reach Cloud Run and do not count
 * against Google's small free internet-egress allowance. Only 200 responses the app marks "public" and that set no
 * cookie are stored; pages, /api, account and admin traffic are never cached.
 *
 * Configuration (wrangler.toml.example):  ORIGIN = "https://fow-xxxxxxxx-uw.a.run.app"
 * Secret (never in Git):                  wrangler secret put PROXY_SHARED_SECRET
 */
const CACHEABLE = /^\/(_next\/static\/|media\/)/;
const STRIP_REQUEST = ["x-proxy-secret", "x-client-ip", "x-forwarded-host", "x-forwarded-proto", "x-forwarded-for", "forwarded", "x-real-ip"];

const worker = {
  async fetch(request, env, ctx) {
    if (!env.ORIGIN || !env.PROXY_SHARED_SECRET) return new Response("Proxy not configured", { status: 500 });
    const incoming = new URL(request.url);
    const cache = globalThis.caches?.default;
    const cacheable = cache && request.method === "GET" && CACHEABLE.test(incoming.pathname)
      && !request.headers.has("authorization") && !request.headers.has("range");
    if (cacheable) {
      const hit = await cache.match(incoming.toString());
      if (hit) return hit;
    }
    const origin = new URL(env.ORIGIN);
    const target = new URL(incoming.pathname + incoming.search, origin);

    const headers = new Headers(request.headers);
    for (const h of STRIP_REQUEST) headers.delete(h);
    headers.set("x-proxy-secret", env.PROXY_SHARED_SECRET);
    headers.set("x-client-ip", request.headers.get("cf-connecting-ip") ?? "");
    headers.set("x-forwarded-host", incoming.host);
    headers.set("x-forwarded-proto", "https");
    headers.delete("host"); // fetch() sets Host to the run.app name, which Cloud Run routes on

    const init = { method: request.method, headers, redirect: "manual" };
    if (request.method !== "GET" && request.method !== "HEAD") { init.body = request.body; init.duplex = "half"; }
    const upstream = await fetch(target, init);

    // Never leak the run.app address in redirects.
    const out = new Headers(upstream.headers);
    const loc = out.get("location");
    if (loc && /^https?:\/\//i.test(loc)) {
      try {
        const l = new URL(loc, target);
        if (l.host === origin.host) out.set("location", new URL(l.pathname + l.search + l.hash, `https://${incoming.host}`).toString());
      } catch { /* leave relative or foreign locations untouched */ }
    }
    const response = new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out });
    const cc = (out.get("cache-control") ?? "").toLowerCase();
    if (cacheable && upstream.status === 200 && /\bpublic\b/.test(cc) && !/no-store|private/.test(cc) && !out.has("set-cookie")) {
      const put = cache.put(incoming.toString(), response.clone());
      if (ctx?.waitUntil) ctx.waitUntil(put); else await put;
    }
    return response;
  },
};

export default worker;
