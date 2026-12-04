import "server-only";
import { q } from "./db";
import { hmac } from "./crypto";

const SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave|yandex|baidu)\./i;
const AI = /(chatgpt\.com|openai\.com|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com|claude\.ai)/i;
const SOCIAL = /(facebook|instagram|t\.co|twitter|x\.com|pinterest|reddit|youtube|tiktok|linkedin|nextdoor)\./i;

export function classifySource(referrer: string | null, ownHost: string, utmSource?: string | null): { source: string; host: string | null } {
  if (utmSource) return { source: `utm:${utmSource.toLowerCase().slice(0, 40)}`, host: null };
  if (!referrer) return { source: "direct", host: null };
  let host: string;
  try { host = new URL(referrer).hostname.replace(/^www\./, ""); } catch { return { source: "direct", host: null }; }
  if (host === ownHost.replace(/^www\./, "")) return { source: "internal", host };
  if (AI.test(host)) return { source: "ai_assistant", host };
  if (SEARCH.test(host)) return { source: "organic_search", host };
  if (SOCIAL.test(host)) return { source: "social", host };
  if (/mail\./.test(host)) return { source: "email", host };
  return { source: "referral", host };
}

/** Cookieless visitor id: rotates daily, cannot be reversed to an IP address. */
export function visitorHash(ip: string, ua: string) {
  const day = new Date().toISOString().slice(0, 10);
  return hmac(`${day}|${ip}|${ua}`).slice(0, 32);
}

export function deviceOf(ua: string) {
  if (/iPad|Tablet/i.test(ua)) return "tablet";
  if (/Mobi|Android|iPhone/i.test(ua)) return "mobile";
  return "desktop";
}

const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|embedly/i;
export const isBot = (ua: string) => BOT.test(ua);

export async function track(e: { name: string; path: string; ip: string; ua: string; referrer?: string | null; utm?: string | null; ownHost: string; vehicleId?: string | null; bookingId?: string | null; valueCents?: number | null }) {
  if (isBot(e.ua)) return;
  const { source, host } = classifySource(e.referrer ?? null, e.ownHost, e.utm);
  await q(
    "INSERT INTO analytics_events(name, path, referrer_host, source, visitor_hash, device, vehicle_id, booking_id, value_cents) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [e.name.slice(0, 40), e.path.slice(0, 300), host, source, visitorHash(e.ip, e.ua), deviceOf(e.ua), e.vehicleId ?? null, e.bookingId ?? null, e.valueCents ?? null],
  );
}
