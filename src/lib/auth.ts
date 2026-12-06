import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { hash, verify } from "@node-rs/argon2";
import { resolveClientIp } from "./client-ip";
import { one, q } from "./db";
import { randomToken, sha256 } from "./crypto";

/** Cookie name is configurable: Firebase Hosting (one option for the custom domain) forwards ONLY a cookie
 * named "__session" to Cloud Run. Default unchanged. */
export const SESSION_COOKIE = /^[A-Za-z0-9_]{1,40}$/.test(process.env.SESSION_COOKIE_NAME ?? "") ? process.env.SESSION_COOKIE_NAME! : "fow_session";
const SESSION_DAYS = 30;
const ADMIN_SESSION_HOURS = 12;

export type User = {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role: "customer" | "admin" | "vehicle_owner";
  totp_enabled: boolean;
  marketing_consent: boolean;
};

export async function hashPassword(pw: string) {
  // argon2id, OWASP-recommended parameters
  return hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
}
export async function verifyPassword(stored: string | null, pw: string) {
  if (!stored) return false;
  try { return await verify(stored, pw); } catch { return false; }
}

export function passwordProblems(pw: string): string | null {
  if (pw.length < 10) return "Password must be at least 10 characters.";
  if (pw.length > 200) return "Password is too long.";
  if (/^(.)\1+$/.test(pw) || ["password123", "1234567890", "qwertyuiop"].includes(pw.toLowerCase())) return "Please choose a less common password.";
  return null;
}

export async function clientIp(): Promise<string> {
  return resolveClientIp(await headers());
}

/**
 * Session cookies are HTTPS-only in production. The single exception is a LOCAL preview on
 * http://localhost (ALLOW_HTTP_PREVIEW=yes), which is ignored whenever the site is in live mode.
 */
export function secureCookies(): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  return !(process.env.ALLOW_HTTP_PREVIEW === "yes" && process.env.SITE_MODE !== "live");
}

export async function createSession(userId: string, opts: { mfaPassed: boolean; admin: boolean }) {
  const token = randomToken(32);
  const h = await headers();
  const hours = opts.admin ? ADMIN_SESSION_HOURS : SESSION_DAYS * 24;
  const expires = new Date(Date.now() + hours * 3600_000);
  await q("INSERT INTO sessions(id, user_id, mfa_passed, ip, user_agent, expires_at) VALUES ($1,$2,$3,$4,$5,$6)", [
    sha256(token), userId, opts.mfaPassed, await clientIp(), (h.get("user-agent") ?? "").slice(0, 300), expires,
  ]);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export const getSession = cache(async (): Promise<{ user: User; sessionId: string; mfaPassed: boolean } | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = await one<User & { session_id: string; mfa_passed: boolean }>(
    `SELECT u.id, u.email, u.name, u.phone, u.role, u.totp_enabled, u.marketing_consent, s.id AS session_id, s.mfa_passed
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = $1 AND s.expires_at > now() AND u.deleted_at IS NULL`,
    [sha256(token)],
  );
  if (!row) return null;
  const { session_id, mfa_passed, ...user } = row;
  return { user, sessionId: session_id, mfaPassed: mfa_passed };
});

export async function getUser(): Promise<User | null> {
  return (await getSession())?.user ?? null;
}

export async function requireUser(next = "/account"): Promise<User> {
  const s = await getSession();
  if (!s) redirect(`/login?next=${encodeURIComponent(next)}`);
  return s.user;
}

export function adminMfaRequired() {
  return process.env.REQUIRE_ADMIN_MFA !== "no";
}

/** Gate for every admin page, action and API route. */
export async function requireAdmin(): Promise<User> {
  const s = await getSession();
  if (!s) redirect("/login?next=/admin");
  if (s.user.role !== "admin") redirect("/account");
  if (adminMfaRequired() && !s.user.totp_enabled) redirect("/mfa/setup");
  // Once two-step verification is enrolled it is ALWAYS enforced, even where enrolment itself is optional.
  if (s.user.totp_enabled && !s.mfaPassed) redirect("/mfa");
  return s.user;
}

/** Non-redirecting variant for route handlers. */
export async function adminOrNull(): Promise<User | null> {
  const s = await getSession();
  if (!s || s.user.role !== "admin") return null;
  if (adminMfaRequired() && !s.user.totp_enabled) return null;
  if (s.user.totp_enabled && !s.mfaPassed) return null;
  return s.user;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await q("DELETE FROM sessions WHERE id = $1", [sha256(token)]);
  jar.delete(SESSION_COOKIE);
}

/** Hours a guest sign-in link stays valid. Single use; the guest can always ask for a fresh one from the sign-in page. */
export const SIGNIN_LINK_HOURS = 72;

/**
 * One-time sign-in link for a guest account (proves they own the email address). Stored hashed in password_resets,
 * so the link also works to set a password. Returns the path to email, e.g. /signin-link?token=…&next=/account/bookings/…
 */
export async function issueSignInLink(userId: string, next?: string): Promise<string> {
  const token = randomToken(32);
  await q("INSERT INTO password_resets(id, user_id, expires_at) VALUES ($1,$2, now() + make_interval(hours => $3))", [sha256(token), userId, SIGNIN_LINK_HOURS]);
  return `/signin-link?token=${token}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
}
