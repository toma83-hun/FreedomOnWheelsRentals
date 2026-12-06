"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import QRCode from "qrcode";
import { one, q, isUniqueViolation } from "@/lib/db";
import { adminMfaRequired, clientIp, createSession, destroySession, getSession, hashPassword, issueSignInLink, passwordProblems, SIGNIN_LINK_HOURS, verifyPassword } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { audit } from "@/lib/audit";
import { decrypt, encrypt, randomToken, sha256 } from "@/lib/crypto";
import { generateTotpSecret, totpUri, matchTotp } from "@/lib/totp";
import { notifyCustomer } from "@/lib/notify";

type State = { error?: string; ok?: boolean; qr?: string; secret?: string } | null;
const safeNext = (n: FormDataEntryValue | null) => (typeof n === "string" && /^\/(?!\/)[\w\-/?=&%.]*$/.test(n) ? n : null);

export async function login(_: State, fd: FormData): Promise<State> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const ip = await clientIp();
  if (!(await rateLimit(`login-ip:${ip}`, 20, 900)).ok || !(await rateLimit(`login-email:${email}`, 8, 900)).ok)
    return { error: "Too many sign-in attempts. Please wait 15 minutes and try again." };
  const u = await one<{ id: string; password_hash: string | null; role: string; locked_until: Date | null; totp_enabled: boolean }>(
    "SELECT id, password_hash, role, locked_until, totp_enabled FROM users WHERE lower(email)=$1 AND deleted_at IS NULL", [email]);
  const ok = await verifyPassword(u?.password_hash ?? "$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQ$invalidinvalidinvalidinvalidinvalidinvalidin", password);
  if (!u || !ok || (u.locked_until && u.locked_until > new Date())) {
    if (u) await q("UPDATE users SET failed_logins = failed_logins + 1, locked_until = CASE WHEN failed_logins + 1 >= 10 THEN now() + interval '30 minutes' END WHERE id=$1", [u.id]);
    await audit(u?.id ?? null, "auth.login_failed", "user", u?.id, { email }, ip);
    return { error: "Incorrect email or password." };
  }
  await q("UPDATE users SET failed_logins=0, locked_until=NULL WHERE id=$1", [u.id]);
  const isAdmin = u.role === "admin";
  await createSession(u.id, { mfaPassed: !isAdmin, admin: isAdmin });
  await audit(u.id, "auth.login", "user", u.id, null, ip);
  const next = safeNext(fd.get("next"));
  if (isAdmin) redirect(u.totp_enabled ? `/mfa${next ? `?next=${encodeURIComponent(next)}` : ""}` : adminMfaRequired() ? "/mfa/setup" : next ?? "/admin");
  redirect(next ?? "/account");
}

export async function register(_: State, fd: FormData): Promise<State> {
  const ip = await clientIp();
  if (!(await rateLimit(`register:${ip}`, 5, 3600)).ok) return { error: "Too many sign-ups from this network. Please try later." };
  const p = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().toLowerCase().email().max(200), phone: z.string().trim().max(40).optional(), password: z.string() }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Please enter your name, a valid email and a password." };
  const pwErr = passwordProblems(p.data.password);
  if (pwErr) return { error: pwErr };
  if (!fd.get("terms")) return { error: "Please accept the terms and privacy policy." };
  const consent = !!fd.get("marketing");
  let id: string;
  try {
    const existing = await one<{ id: string; password_hash: string | null }>("SELECT id, password_hash FROM users WHERE lower(email)=$1", [p.data.email]);
    if (existing?.password_hash) return { error: "An account with this email already exists. Please sign in." };
    const hash = await hashPassword(p.data.password);
    if (existing) {
      // Account created by the owner for a manual booking — let the guest claim it.
      await q("UPDATE users SET name=$2, phone=coalesce($3, phone), password_hash=$4, marketing_consent=$5, marketing_consent_at=CASE WHEN $5 THEN now() END WHERE id=$1", [existing.id, p.data.name, p.data.phone || null, hash, consent]);
      id = existing.id;
    } else {
      id = (await one<{ id: string }>("INSERT INTO users(email, name, phone, password_hash, marketing_consent, marketing_consent_at) VALUES ($1,$2,$3,$4,$5, CASE WHEN $5 THEN now() END) RETURNING id", [p.data.email, p.data.name, p.data.phone || null, hash, consent]))!.id;
    }
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "An account with this email already exists." };
    throw e;
  }
  await audit(id, "auth.register", "user", id, { marketing: consent }, ip);
  await createSession(id, { mfaPassed: true, admin: false });
  redirect(safeNext(fd.get("next")) ?? "/account");
}

export async function logout() {
  await destroySession();
  redirect("/");
}

export async function verifyMfa(_: State, fd: FormData): Promise<State> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!(await rateLimit(`mfa:${s.user.id}`, 10, 900)).ok) return { error: "Too many attempts. Please wait 15 minutes." };
  const row = await one<{ totp_secret: string | null }>("SELECT totp_secret FROM users WHERE id=$1", [s.user.id]);
  const code = String(fd.get("code") ?? "").replace(/\s/g, "");
  const step = row?.totp_secret ? matchTotp(decrypt(row.totp_secret), code) : null;
  // Atomically accept each code only once: the time-step must be newer than the last one used.
  const fresh = step !== null && (await one("UPDATE users SET totp_last_step=$2 WHERE id=$1 AND (totp_last_step IS NULL OR totp_last_step < $2) RETURNING id", [s.user.id, step]));
  if (!fresh) {
    await audit(s.user.id, "auth.mfa_failed", "user", s.user.id, null, await clientIp());
    return { error: "That code didn't work. Wait for a new code in your authenticator app and try again." };
  }
  await q("UPDATE sessions SET mfa_passed=true WHERE id=$1", [s.sessionId]);
  await audit(s.user.id, "auth.mfa_passed", "user", s.user.id, null, await clientIp());
  redirect(safeNext(fd.get("next")) ?? "/admin");
}

export async function startMfaSetup(): Promise<State> {
  const s = await getSession();
  if (!s) redirect("/login");
  const secret = generateTotpSecret();
  await q("UPDATE users SET totp_secret=$2 WHERE id=$1 AND NOT totp_enabled", [s.user.id, encrypt(secret)]);
  const qr = await QRCode.toDataURL(totpUri(secret, s.user.email), { margin: 1, width: 220 });
  return { qr, secret };
}

export async function confirmMfaSetup(_: State, fd: FormData): Promise<State> {
  const s = await getSession();
  if (!s) redirect("/login");
  const row = await one<{ totp_secret: string | null; totp_enabled: boolean }>("SELECT totp_secret, totp_enabled FROM users WHERE id=$1", [s.user.id]);
  if (row?.totp_enabled) redirect("/admin");
  const code = String(fd.get("code") ?? "").replace(/\s/g, "");
  const step = row?.totp_secret ? matchTotp(decrypt(row.totp_secret), code) : null;
  if (step === null) return { error: "That code didn't match. Make sure your phone's clock is set automatically and try again." };
  await q("UPDATE users SET totp_enabled=true, totp_last_step=$2 WHERE id=$1", [s.user.id, step]);
  await q("UPDATE sessions SET mfa_passed=true WHERE id=$1", [s.sessionId]);
  await audit(s.user.id, "auth.mfa_enabled", "user", s.user.id, null, await clientIp());
  redirect("/admin");
}

export async function requestReset(_: State, fd: FormData): Promise<State> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!(await rateLimit(`reset:${await clientIp()}`, 5, 3600)).ok) return { ok: true };
  const u = await one<{ id: string; password_hash: string | null; role: string }>("SELECT id, password_hash, role FROM users WHERE lower(email)=$1 AND deleted_at IS NULL", [email]);
  if (u && !u.password_hash && u.role !== "admin") {
    // Guest account created with a booking request: email a one-time sign-in link (it can also set a password).
    const link = await issueSignInLink(u.id, "/account");
    await notifyCustomer(u.id, { subject: "Your sign-in link", body: `Use the link below to sign in to your Freedom on Wheels account and see your trips. It works once and expires in ${SIGNIN_LINK_HOURS} hours. If you didn't ask for this, you can ignore this email.`, url: link });
  } else if (u) {
    const token = randomToken(32);
    await q("INSERT INTO password_resets(id, user_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')", [sha256(token), u.id]);
    await notifyCustomer(u.id, { subject: "Reset your password", body: "Use the link below to choose a new password. It expires in 1 hour. If you didn't request this, you can ignore this email.", url: `/reset?token=${token}` });
  }
  return { ok: true }; // same response whether or not the account exists
}

export async function completeReset(_: State, fd: FormData): Promise<State> {
  const token = String(fd.get("token") ?? "");
  const pw = String(fd.get("password") ?? "");
  const err = passwordProblems(pw);
  if (err) return { error: err };
  const r = await one<{ user_id: string }>("UPDATE password_resets SET used_at=now() WHERE id=$1 AND used_at IS NULL AND expires_at > now() RETURNING user_id", [sha256(token)]);
  if (!r) return { error: "This reset link is invalid or has expired." };
  await q("UPDATE users SET password_hash=$2, failed_logins=0, locked_until=NULL WHERE id=$1", [r.user_id, await hashPassword(pw)]);
  await q("DELETE FROM sessions WHERE user_id=$1", [r.user_id]);
  await audit(r.user_id, "auth.password_reset", "user", r.user_id, null, await clientIp());
  redirect("/login?reset=1");
}

/** Guest sign-in link (from a booking request or "email me a link"). Optional password lets them sign in normally next time. */
export async function redeemSignInLink(_: State, fd: FormData): Promise<State> {
  const token = String(fd.get("token") ?? "");
  const pw = String(fd.get("password") ?? "");
  const ip = await clientIp();
  if (!(await rateLimit(`signin-link:${ip}`, 20, 900)).ok) return { error: "Too many attempts. Please wait 15 minutes and try again." };
  if (pw) { const err = passwordProblems(pw); if (err) return { error: err }; }
  const r = await one<{ user_id: string }>(
    `UPDATE password_resets pr SET used_at=now() FROM users u
      WHERE pr.id=$1 AND pr.used_at IS NULL AND pr.expires_at > now() AND u.id = pr.user_id AND u.deleted_at IS NULL AND u.role <> 'admin'
      RETURNING pr.user_id`, [sha256(token)]);
  if (!r) return { error: "This sign-in link has already been used or has expired. You can ask for a new one below." };
  if (pw) await q("UPDATE users SET password_hash=$2, failed_logins=0, locked_until=NULL WHERE id=$1", [r.user_id, await hashPassword(pw)]);
  await createSession(r.user_id, { mfaPassed: true, admin: false });
  await audit(r.user_id, "auth.signin_link", "user", r.user_id, { passwordSet: !!pw }, ip);
  redirect(safeNext(fd.get("next")) ?? "/account");
}
