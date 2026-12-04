import "server-only";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { rateLimit } from "./ratelimit";
import { appUrl } from "./settings";
import { resolveClientIp } from "./client-ip";

/** Trusted client IP for this deployment (see src/lib/client-ip.ts). */
export async function ipFromHeaders() {
  return resolveClientIp(await headers());
}

export const noStore = { "Cache-Control": "private, no-store, max-age=0" };

export function json(data: unknown, init: number | ResponseInit = 200) {
  const i = typeof init === "number" ? { status: init } : init;
  return NextResponse.json(data, { ...i, headers: { ...noStore, ...(i.headers ?? {}) } });
}

export async function limited(bucket: string, limit: number, windowSec: number) {
  const ip = await ipFromHeaders();
  const r = await rateLimit(`${bucket}:${ip}`, limit, windowSec);
  return r.ok ? null : json({ error: "Too many requests. Please wait a moment." }, 429);
}

/** CSRF defence for JSON route handlers: same-origin requests only. (Server Actions are origin-checked by Next.) */
export async function sameOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  if (!origin) return h.get("sec-fetch-site") !== "cross-site";
  const host = h.get("x-forwarded-host") ?? h.get("host");
  try {
    const o = new URL(origin);
    return o.host === host || o.origin === new URL(appUrl()).origin;
  } catch { return false; }
}
