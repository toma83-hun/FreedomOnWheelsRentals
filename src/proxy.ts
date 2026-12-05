import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { GATE_COOKIE, GATE_PATH, gatePassword, gateToken, publicOrigin, safeEqual } from "@/lib/preview-gate";

/**
 * Origin lock (Cloud Run behind the Cloudflare Worker proxy in deploy/cloudflare/).
 *
 * Cloud Run services are always reachable at their *.run.app address. When PROXY_SHARED_SECRET is set, every
 * request must carry the matching X-Proxy-Secret header, which only the Worker adds. That means:
 *  - the visitor IP header set by the Worker (CLIENT_IP_HEADER=x-client-ip) cannot be forged, so per-IP rate
 *    limits hold;
 *  - bots hitting the run.app address directly get a cheap 403 instead of rendering pages (cost protection);
 *  - all public traffic passes Cloudflare's free DDoS protection and the Worker's hard daily request cap.
 *
 * Exempt: /api/cron/* — called by Cloud Scheduler directly and protected by its own CRON_SECRET bearer token.
 * Without PROXY_SHARED_SECRET (VPS behind Caddy, local development) this proxy does nothing.
 *
 * Remote-preview password gate (src/lib/preview-gate.ts): when PREVIEW_ACCESS_PASSWORD is set, every request
 * except the password page needs the gate cookie, and all responses carry X-Robots-Tag: noindex.
 */
const enc = new TextEncoder();
function equal(a: string, b: string) {
  const x = enc.encode(a), y = enc.encode(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function proxy(request: NextRequest) {
  const secret = process.env.PROXY_SHARED_SECRET;
  if (secret && !request.nextUrl.pathname.startsWith("/api/cron/") && !equal(request.headers.get("x-proxy-secret") ?? "", secret)) {
    return new NextResponse("Forbidden", { status: 403, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" } });
  }
  return previewGate(request);
}

function previewGate(request: NextRequest) {
  const password = gatePassword();
  if (!password) return NextResponse.next();
  const path = request.nextUrl.pathname;
  // App manifests and icons are fetched by the browser WITHOUT cookies when installing to the home screen. They hold
  // nothing private, so they stay reachable; every page and API remains behind the preview password.
  const installAsset = path === "/manifest.webmanifest" || path === "/admin.webmanifest" || path.startsWith("/icons/") || path === "/icon.svg";
  const ok = path === GATE_PATH || installAsset || safeEqual(request.cookies.get(GATE_COOKIE)?.value ?? "", gateToken(password));
  if (ok) {
    const res = NextResponse.next();
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
  if (request.method === "GET" || request.method === "HEAD") {
    // Absolute redirect (Next requires it) built from the address the visitor actually used: behind a tunnel the
    // request arrives as plain http, but the visitor's address is https://<tunnel host>.
    const location = `${publicOrigin(request.headers, request.nextUrl)}${GATE_PATH}?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return new NextResponse(null, { status: 303, headers: { ...headers, Location: location } });
  }
  return new NextResponse("Preview password required", { status: 401, headers: { ...headers, "Content-Type": "text/plain" } });
}
