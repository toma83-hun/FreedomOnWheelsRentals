import "server-only";
import nodemailer from "nodemailer";
import webpush from "web-push";
import { isUniqueViolation, one, q } from "./db";
import { appUrl } from "./settings";

type Msg = { subject: string; body: string; url?: string; bookingId?: string | null; dedupeKey?: string };

function mailer() {
  if (!process.env.SMTP_HOST) return null;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
}

function pushReady() {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:owner@example.com", pub, priv);
  return true;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function emailHtml(m: Msg) {
  const link = m.url ? `${appUrl()}${m.url}` : null;
  return `<!doctype html><html><body style="margin:0;background:#f5f1ea;font-family:Georgia,serif;color:#1f2a24">
  <div style="max-width:560px;margin:0 auto;padding:32px 24px">
    <div style="font-size:20px;letter-spacing:.04em;color:#2f4a3a;margin-bottom:24px"><strong>FreedomOnWheels</strong> Rentals</div>
    <div style="background:#fff;border-radius:16px;padding:28px;font-family:Arial,sans-serif;font-size:15px;line-height:1.6">
      <h1 style="font-family:Georgia,serif;font-size:22px;margin:0 0 12px">${escapeHtml(m.subject)}</h1>
      ${escapeHtml(m.body).replace(/\n/g, "<br>")}
      ${link ? `<p style="margin-top:24px"><a href="${link}" style="background:#c8692c;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;display:inline-block">Open</a></p>` : ""}
    </div>
    <p style="font-family:Arial,sans-serif;font-size:12px;color:#6b7280;margin-top:20px">FreedomOnWheels Rentals · San Marcos, California</p>
  </div></body></html>`;
}

async function record(row: { channel: string; audience: string; userId?: string | null; to?: string | null; status: string; error?: string | null } & Msg) {
  try {
    return await one<{ id: string }>(
      `INSERT INTO notifications(channel, audience, user_id, booking_id, to_address, subject, body, url, status, error, dedupe_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [row.channel, row.audience, row.userId ?? null, row.bookingId ?? null, row.to ?? null, row.subject, row.body, row.url ?? null, row.status, row.error ?? null, row.dedupeKey ?? null],
    );
  } catch (e) {
    if (isUniqueViolation(e)) return null; // already sent (dedupe)
    throw e;
  }
}

async function sendEmail(to: string, m: Msg) {
  const t = mailer();
  if (!t) return { status: "skipped", error: "No SMTP provider configured (message kept in outbox)" };
  try {
    await t.sendMail({ from: process.env.EMAIL_FROM, to, subject: m.subject, text: `${m.body}${m.url ? `\n\n${appUrl()}${m.url}` : ""}`, html: emailHtml(m) });
    return { status: "sent", error: null };
  } catch (e) {
    return { status: "failed", error: String((e as Error).message).slice(0, 500) };
  }
}

async function sendPushToUser(userId: string, m: Msg): Promise<number> {
  if (!pushReady()) return 0;
  const subs = await q<{ id: string; endpoint: string; p256dh: string; auth: string }>("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id=$1", [userId]);
  let delivered = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: m.subject, body: m.body.slice(0, 180), url: m.url ?? "/" }), { TTL: 3600, urgency: "high" });
      delivered++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await q("DELETE FROM push_subscriptions WHERE id=$1", [s.id]);
    }
  }
  return delivered;
}

/** Owner alert: push to every admin device; email fallback when push is unavailable or fails. Deduped by dedupeKey. */
export async function notifyOwner(m: Msg) {
  // Reserve the dedupe key first so concurrent callers don't double-send.
  const marker = await record({ channel: "in_app", audience: "owner", status: "sent", ...m });
  if (!marker && m.dedupeKey) return;
  const admins = await q<{ id: string; email: string }>("SELECT id, email FROM users WHERE role='admin' AND deleted_at IS NULL");
  let pushed = 0;
  for (const a of admins) pushed += await sendPushToUser(a.id, m);
  if (pushed > 0) await record({ channel: "push", audience: "owner", status: "sent", ...m, dedupeKey: undefined });
  else {
    const to = process.env.OWNER_ALERT_EMAIL || admins[0]?.email;
    if (to) {
      const r = await sendEmail(to, m);
      await record({ channel: "email", audience: "owner", to, ...r, ...m, dedupeKey: undefined });
    }
  }
}

export async function notifyCustomer(userId: string | null, m: Msg) {
  if (!userId) return;
  const u = await one<{ email: string; deleted_at: string | null }>("SELECT email, deleted_at FROM users WHERE id=$1", [userId]);
  if (!u || u.deleted_at) return;
  const marker = await record({ channel: "in_app", audience: "customer", userId, status: "sent", ...m });
  if (!marker && m.dedupeKey) return;
  const r = await sendEmail(u.email, m);
  await record({ channel: "email", audience: "customer", userId, to: u.email, ...r, ...m, dedupeKey: undefined });
  const pushed = await sendPushToUser(userId, m);
  if (pushed) await record({ channel: "push", audience: "customer", userId, status: "sent", ...m, dedupeKey: undefined });
}
