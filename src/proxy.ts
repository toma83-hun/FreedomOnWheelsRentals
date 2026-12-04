import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";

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
 */
const enc = new TextEncoder();
function equal(a: string, b: string) {
  const x = enc.encode(a), y = enc.encode(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function proxy(request: NextRequest) {
  const secret = process.env.PROXY_SHARED_SECRET;
  if (!secret) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/cron/")) return NextResponse.next();
  if (equal(request.headers.get("x-proxy-secret") ?? "", secret)) return NextResponse.next();
  return new NextResponse("Forbidden", { status: 403, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" } });
}
