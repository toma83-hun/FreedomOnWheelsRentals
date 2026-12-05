/**
 * End-to-end payment path with STRIPE-SHAPED events, without any real Stripe account or card:
 * signed webhook deliveries go through the real /api/stripe/webhook route (signature check with a test secret),
 * then we check that the guest trip, owner booking, calendar and finance ledger agree, and that each guest/owner
 * email is handed to an SMTP server exactly once (a local in-process sink stands in for the email provider).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import net from "node:net";
import Stripe from "stripe";
import { pool, q, one } from "@/lib/db";
import { approveBooking, createBookingRequest, BookingError } from "@/lib/booking";
import { runExpire } from "@/lib/jobs";
import { notifyCustomer, notifyOwner, resendEmail } from "@/lib/notify";
import { financeSummary, periodFor } from "@/lib/reports";
import { addDays, todayLA } from "@/lib/dates";
import { POST as webhook } from "@/app/api/stripe/webhook/route";

const d = (n: number) => addDays(todayLA(), n);
const WHSEC = "whsec_test_local_only_0000000000000000";
const signer = new Stripe("sk_test_dummy_not_a_real_key");
let vehicleId = "", guestA = "", guestB = "";

// ---- minimal SMTP sink (no TLS, no auth) ----
type Mail = { to: string; subject: string };
const inbox: Mail[] = [];
let smtp: net.Server;
function startSmtp(): Promise<number> {
  smtp = net.createServer((sock) => {
    let data = false, buf = "", rcpt = "";
    sock.write("220 sink ESMTP\r\n");
    sock.on("data", (chunk) => {
      buf += chunk.toString();
      let i: number;
      while (true) {
        if (data) {
          i = buf.indexOf("\r\n.\r\n");
          if (i < 0) return;
          const msg = buf.slice(0, i); buf = buf.slice(i + 5); data = false;
          const subj = /^Subject: (.*(?:\r\n[ \t].*)*)/m.exec(msg)?.[1].replace(/\r\n[ \t]/g, " ") ?? "";
          inbox.push({ to: rcpt, subject: decodeSubject(subj) });
          sock.write("250 OK queued\r\n");
          continue;
        }
        i = buf.indexOf("\r\n");
        if (i < 0) return;
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === "EHLO" || cmd === "HELO") sock.write("250-sink\r\n250 8BITMIME\r\n");
        else if (cmd === "MAIL") sock.write("250 OK\r\n");
        else if (cmd === "RCPT") { rcpt = /<([^>]+)>/.exec(line)?.[1] ?? ""; sock.write("250 OK\r\n"); }
        else if (cmd === "DATA") { data = true; sock.write("354 go\r\n"); }
        else if (cmd === "QUIT") { sock.end("221 bye\r\n"); return; }
        else sock.write("250 OK\r\n");
      }
    });
  });
  return new Promise((r) => smtp.listen(0, "127.0.0.1", () => r((smtp.address() as net.AddressInfo).port)));
}
function decodeSubject(s: string) {
  return s.replace(/=\?utf-8\?([QB])\?([^?]*)\?=/gi, (_, enc: string, txt: string) =>
    enc.toUpperCase() === "B" ? Buffer.from(txt, "base64").toString("utf8") : txt.replace(/_/g, " ").replace(/=([0-9A-F]{2})/gi, (_m: string, h: string) => String.fromCharCode(parseInt(h, 16)))).replace(/\s+/g, " ").trim();
}

async function deliver(event: object) {
  const payload = JSON.stringify(event);
  const header = signer.webhooks.generateTestHeaderString({ payload, secret: WHSEC });
  return webhook(new Request("http://localhost/api/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": header } }));
}

beforeAll(async () => {
  const db = await one<{ d: string }>("SELECT current_database() d");
  if (!db!.d.endsWith("_test")) throw new Error("test database only");
  process.env.STRIPE_WEBHOOK_SECRET = WHSEC;
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = String(await startSmtp());
  process.env.EMAIL_FROM = "FreedomOnWheels Test <test@example.test>";
  process.env.OWNER_ALERT_EMAIL = "owner-inbox@example.test";
  await q("TRUNCATE users, vehicles, vehicle_owners, settings RESTART IDENTITY CASCADE");
  vehicleId = (await one<{ id: string }>(
    `INSERT INTO vehicles(slug, name, year, is_active, base_nightly_cents, min_nights, turnaround_days) VALUES ('test-rv','Test RV',2020,true,29900,2,0) RETURNING id`))!.id;
  const mk = async (email: string, role = "customer") => (await one<{ id: string }>("INSERT INTO users(email, name, role) VALUES ($1,$1,$2) RETURNING id", [email, role]))!.id;
  guestA = await mk("guest-a@example.test"); guestB = await mk("guest-b@example.test"); await mk("admin@example.test", "admin");
});
beforeEach(async () => {
  inbox.length = 0;
  await q("TRUNCATE bookings, occupancy, booking_events, payments, refunds, webhook_events, notifications, analytics_events, audit_logs RESTART IDENTITY CASCADE");
});
afterAll(async () => { smtp?.close(); await pool.end(); });

/** Request → owner approval → a pending Stripe checkout row (as startCheckout would create with a real session). */
async function approvedWithCheckout(start = d(40), end = d(43), session = "cs_test_a") {
  const b = await createBookingRequest({ vehicleId, customerId: guestA, start, end, guests: 2 });
  const a = await approveBooking(b.id, null as unknown as string);
  const p = await one<{ id: string }>(
    `INSERT INTO payments(booking_id, purpose, provider, status, amount_cents, idempotency_key, checkout_session_id, checkout_expires_at)
     VALUES ($1, CASE WHEN $2::int >= $3::int THEN 'full' ELSE 'reservation' END, 'stripe', 'pending', $2::int, $4, $5, now() + interval '30 minutes') RETURNING id`,
    [b.id, a.reservation_payment_cents, a.total_cents, `${b.id}:1`, session]);
  return { b: a, paymentId: p!.id };
}
const completed = (id: string, session: string, amount: number) => ({ id, object: "event", type: "checkout.session.completed", data: { object: { id: session, object: "checkout.session", payment_status: "paid", amount_total: amount, payment_intent: `pi_${session}` } } });

describe("Stripe-shaped payment flow through the signed webhook route", () => {
  it("rejects an unsigned or wrongly signed delivery", async () => {
    const r = await webhook(new Request("http://localhost/api/stripe/webhook", { method: "POST", body: "{}", headers: { "stripe-signature": "t=1,v1=bad" } }));
    expect(r.status).toBe(400);
  });

  it("successful payment updates booking, calendar, ledger and emails exactly once, even when Stripe redelivers", async () => {
    const { b, paymentId } = await approvedWithCheckout();
    const evt = completed("evt_ok_1", "cs_test_a", b.reservation_payment_cents);
    expect((await deliver(evt)).status).toBe(200);
    expect((await deliver(evt)).status).toBe(200); // duplicate delivery of the same event
    expect((await deliver({ ...evt, id: "evt_ok_2" })).status).toBe(200); // a different event for the same session

    const booking = await one<{ status: string }>("SELECT status FROM bookings WHERE id=$1", [b.id]);
    const occ = await q<{ kind: string; expires_at: string | null }>("SELECT kind, expires_at FROM occupancy WHERE booking_id=$1 AND active", [b.id]);
    const pays = await q<{ status: string; amount_cents: number }>("SELECT status, amount_cents FROM payments WHERE booking_id=$1", [b.id]);
    const fin = await financeSummary(periodFor("30d"));
    expect(booking!.status).toBe("confirmed");
    expect(occ).toEqual([{ kind: "confirmed", expires_at: null }]);
    expect(pays).toEqual([{ status: "succeeded", amount_cents: b.reservation_payment_cents }]);
    expect(fin.revenueCents).toBe(b.reservation_payment_cents);
    expect((await one<{ n: number }>("SELECT count(*)::int n FROM booking_events WHERE booking_id=$1 AND type='payment'", [b.id]))!.n).toBe(1);
    // Exactly one payment email to the guest and one to the business inbox, both accepted by the SMTP server.
    expect(inbox.filter((m) => m.to === "guest-a@example.test" && m.subject.startsWith("Payment confirmed"))).toHaveLength(1);
    expect(inbox.filter((m) => m.to === "owner-inbox@example.test" && m.subject.startsWith("Payment received"))).toHaveLength(1);
    const rows = await q<{ status: string }>("SELECT status FROM notifications WHERE booking_id=$1 AND channel='email' AND subject LIKE 'Payment%'", [b.id]);
    expect(rows.map((r) => r.status)).toEqual(["sent", "sent"]);
    expect(paymentId).toBeTruthy();
  });

  it("a failed payment leaves the booking awaiting payment and the dates held; nothing reaches the ledger", async () => {
    const { b } = await approvedWithCheckout(d(50), d(53), "cs_test_fail");
    expect((await deliver({ id: "evt_fail", object: "event", type: "checkout.session.async_payment_failed", data: { object: { id: "cs_test_fail", object: "checkout.session" } } })).status).toBe(200);
    expect((await one<{ status: string }>("SELECT status FROM bookings WHERE id=$1", [b.id]))!.status).toBe("approved");
    expect((await one<{ status: string }>("SELECT status FROM payments WHERE booking_id=$1", [b.id]))!.status).toBe("failed");
    expect((await one<{ kind: string }>("SELECT kind FROM occupancy WHERE booking_id=$1 AND active", [b.id]))!.kind).toBe("hold");
    expect((await financeSummary(periodFor("30d"))).revenueCents).toBe(0);
    // A late "completed" for the failed session must not confirm it.
    await deliver(completed("evt_late", "cs_test_fail", b.reservation_payment_cents));
    expect((await one<{ status: string }>("SELECT status FROM bookings WHERE id=$1", [b.id]))!.status).toBe("approved");
  });

  it("held dates can't be requested by another guest; once the hold expires they are released", async () => {
    const { b } = await approvedWithCheckout(d(60), d(64), "cs_test_exp");
    await expect(createBookingRequest({ vehicleId, customerId: guestB, start: d(62), end: d(66), guests: 2 })).rejects.toBeInstanceOf(BookingError);
    await deliver({ id: "evt_exp", object: "event", type: "checkout.session.expired", data: { object: { id: "cs_test_exp", object: "checkout.session" } } });
    expect((await one<{ status: string }>("SELECT status FROM payments WHERE booking_id=$1", [b.id]))!.status).toBe("expired");
    await q("UPDATE bookings SET payment_due_at=now() - interval '1 minute', hold_expires_at=now() - interval '1 minute' WHERE id=$1", [b.id]);
    await q("UPDATE occupancy SET expires_at=now() - interval '1 minute' WHERE booking_id=$1", [b.id]);
    await runExpire();
    expect((await one<{ status: string }>("SELECT status FROM bookings WHERE id=$1", [b.id]))!.status).toBe("expired");
    expect(inbox.some((m) => m.to === "guest-a@example.test" && m.subject.includes("expired"))).toBe(true);
    const nb = await createBookingRequest({ vehicleId, customerId: guestB, start: d(62), end: d(66), guests: 2 });
    expect(nb.status).toBe("requested");
  });

  it("overlapping requests can't produce two confirmed bookings, even if both guests manage to pay", async () => {
    const { b } = await approvedWithCheckout(d(70), d(74), "cs_ov_1");
    await deliver(completed("evt_ov_1", "cs_ov_1", b.reservation_payment_cents));
    await expect(createBookingRequest({ vehicleId, customerId: guestB, start: d(73), end: d(76), guests: 2 })).rejects.toBeInstanceOf(BookingError);
    expect((await one<{ n: number }>("SELECT count(*)::int n FROM bookings WHERE status='confirmed' AND daterange(start_date,end_date) && daterange($1::date,$2::date)", [d(70), d(76)]))!.n).toBe(1);
  });
});

describe("email delivery outcomes are visible to the owner", () => {
  it("records a provider failure without losing the booking, and a retry succeeds", async () => {
    const b = await createBookingRequest({ vehicleId, customerId: guestA, start: d(80), end: d(83), guests: 2 });
    const good = process.env.SMTP_PORT;
    process.env.SMTP_PORT = "1"; // nothing listens here: the provider is unreachable
    const r = await notifyCustomer(guestA, { subject: `Approved! Pay to confirm your trip — ${b.ref}`, body: "x", bookingId: b.id, dedupeKey: `approved:${b.id}` });
    expect(r.status).toBe("failed");
    const row = await one<{ id: string; status: string; error: string }>("SELECT id, status, error FROM notifications WHERE booking_id=$1 AND channel='email'", [b.id]);
    expect(row!.status).toBe("failed");
    expect((await one<{ status: string }>("SELECT status FROM bookings WHERE id=$1", [b.id]))!.status).toBe("requested");
    process.env.SMTP_PORT = good;
    expect((await resendEmail(row!.id)).status).toBe("sent");
    expect(inbox.filter((m) => m.subject.startsWith("Approved!"))).toHaveLength(1);
  });

  it("owner alerts always go to the designated business inbox", async () => {
    const r = await notifyOwner({ subject: "New booking request FOW-TEST01", body: "x", dedupeKey: "request:test" });
    expect(r.status).toBe("sent");
    expect(inbox).toEqual([{ to: "owner-inbox@example.test", subject: "New booking request FOW-TEST01" }]);
    expect((await notifyOwner({ subject: "New booking request FOW-TEST01", body: "x", dedupeKey: "request:test" })).status).toBe("duplicate");
    expect(inbox).toHaveLength(1);
  });
});
