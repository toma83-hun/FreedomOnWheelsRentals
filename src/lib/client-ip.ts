/**
 * Which client IP to trust for rate limits, audit logs and analytics. Pure function (unit-tested).
 *
 * Deployment-specific, because each front proxy reports the visitor differently:
 *  - VPS behind Caddy: Caddy replaces X-Forwarded-For with the real client address, so the header has one entry.
 *  - Google Cloud Run: Google's front end APPENDS the address it saw to whatever X-Forwarded-For the client sent,
 *    so the LEFTMOST entry is attacker-controlled. Only entries counted from the right are trustworthy.
 *  - Behind the Cloudflare Worker proxy (deploy/cloudflare): the Worker sends the visitor address in a dedicated
 *    header (CLIENT_IP_HEADER=x-client-ip), and the origin lock (PROXY_SHARED_SECRET) guarantees the request came
 *    through the Worker, so that header cannot be forged.
 *
 * Settings:
 *  CLIENT_IP_HEADER    use this header instead of X-Forwarded-For (e.g. x-client-ip, x-fah-client-ip)
 *  TRUSTED_PROXY_HOPS  number of trusted proxies that append to X-Forwarded-For AFTER the hop that saw the
 *                      client (default 0 = the rightmost entry is the client address)
 */
type HeaderBag = { get(name: string): string | null };

const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-f:.]+$/i;

function clean(v: string | null | undefined): string | null {
  if (!v) return null;
  let s = v.trim();
  if (s.startsWith("[")) s = s.slice(1, s.indexOf("]") > 0 ? s.indexOf("]") : undefined); // [ipv6]:port
  else if (IPV4.test(s.split(":")[0]) && s.split(":").length === 2) s = s.split(":")[0]; // ipv4:port
  if (s.length > 45 || !(IPV4.test(s) || (s.includes(":") && IPV6.test(s)))) return null;
  return s.toLowerCase();
}

export function resolveClientIp(h: HeaderBag, env: Record<string, string | undefined> = process.env): string {
  const header = env.CLIENT_IP_HEADER?.trim().toLowerCase();
  if (header) return clean(h.get(header)) ?? "unknown";
  const xff = (h.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (xff.length) {
    const hops = Math.max(0, Number(env.TRUSTED_PROXY_HOPS) || 0);
    const idx = xff.length - 1 - hops;
    const ip = clean(xff[Math.max(0, idx)]);
    if (ip) return ip;
  }
  return clean(h.get("x-real-ip")) ?? "unknown";
}

/** The site's public host (for analytics "internal" referrers): APP_URL's host, never a proxy-internal hostname. */
export function publicHost(h: HeaderBag, env: Record<string, string | undefined> = process.env): string {
  try { if (env.APP_URL) return new URL(env.APP_URL).host; } catch { /* fall through */ }
  return h.get("host") ?? "";
}
