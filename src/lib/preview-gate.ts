/**
 * Password gate for a temporary REMOTE preview (e.g. a Cloudflare quick tunnel for an external review).
 * Active only when PREVIEW_ACCESS_PASSWORD or PREVIEW_ACCESS_HASH is set (the remote-preview launcher sets a fresh random one each time).
 * Every page, asset and API requires the gate cookie; the only open path is the password page itself.
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const GATE_COOKIE = "fow_preview_gate";
export const GATE_PATH = "/preview-access";
export const GATE_MAX_AGE = 12 * 60 * 60; // 12 hours

/**
 * The gate's identity: PREVIEW_ACCESS_HASH (a one-way scrypt hash, "scrypt:<salt hex>:<hash hex>", N=16384 r=8 p=1)
 * when set, otherwise PREVIEW_ACCESS_PASSWORD. The hash lets the password be rotated without the password itself
 * being stored anywhere (it is committed to the staging config as a hash only). null = gate off.
 */
export function gatePassword(): string | null {
  const h = (process.env.PREVIEW_ACCESS_HASH ?? "").trim();
  if (h) return h;
  const p = process.env.PREVIEW_ACCESS_PASSWORD ?? "";
  return p.length > 0 ? p : null;
}

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashGatePassword(password: string, salt = randomBytes(16)): string {
  return `scrypt:${salt.toString("hex")}:${scryptSync(password, salt, 32, SCRYPT).toString("hex")}`;
}

/** Checks a submitted password against the configured hash or plain password (constant-time). */
export function checkGatePassword(input: string): boolean {
  const configured = gatePassword();
  if (!configured) return false;
  const m = configured.match(/^scrypt:([0-9a-f]{32}):([0-9a-f]{64})$/);
  if (!m) return safeEqual(input, configured);
  const got = scryptSync(input, Buffer.from(m[1], "hex"), 32, SCRYPT);
  return timingSafeEqual(got, Buffer.from(m[2], "hex"));
}

/** Cookie value: HMAC of the password, so the password itself is never stored in the browser. */
export function gateToken(password: string): string {
  return createHmac("sha256", process.env.APP_SECRET ?? "fow-preview-gate").update(`preview-gate:${password}`).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Only same-site relative paths are allowed as the post-login destination. */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

/** The origin the visitor used (behind a tunnel the app sees plain http, but the visitor is on https://<tunnel host>). */
export function publicOrigin(h: Headers, fallback: URL): string {
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? fallback.host;
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() ?? fallback.protocol.replace(":", "");
  return `${proto === "https" ? "https" : "http"}://${host}`;
}
