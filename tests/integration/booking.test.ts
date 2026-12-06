/**
 * Integration tests against a real PostgreSQL test database (fow_test by default; see vitest.config.mts).
 * They exercise the actual SQL: exclusion constraint, row locks, partial unique indexes and webhook dedupe.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { pool, q, one } from "@/lib/db";
import { addBookingCharge, approveBooking, buildQuote, cancelBooking, createBookingRequest, BookingError, declineBooking, getVehicle, modifyBooking, removeBookingCharge } from "@/lib/booking";
import { assertPaymentsAllowed, completeSimulatedPayment, handleStripeEvent, settlePayment, startCheckout, PaymentError } from "@/lib/payments";
import { tx } from "@/lib/db";
import { addDays, todayLA } from "@/lib/dates";

/** Date N days from today (keeps tests inside the booking window whenever they run). */
const d = (n: number) => addDays(todayLA(), n);

let vehicleId = "", guestA = "", guestB = "", adminId = "";

async function reset() {
  await q(`TRUNCATE bookings, occupancy, booking_events, payments, refunds, webhook_events, notifications, analytics_events, audit_logs, agreements, documents RESTART IDENTITY CASCADE`);
}

beforeAll(async () => {
  const db = await one<{ d: string }>("SELECT current_database() d");
  if (!db!.d.endsWith("_test")) throw new Error(`Refusing to run integration tests against non-test database "${db!.d}"`);
  await q("TRUNCATE users, vehicles, vehicle_owners, settings RESTART IDENTITY CASCADE");
  const owner = await one<{ id: string }>("INSERT INTO vehicle_owners(name, is_business, owner_share_bps) VALUES ('Biz', true, 10000) RETURNING id");
  vehicleId = (await one<{ id: string }>(
    `INSERT INTO vehicles(slug, name, year, make, model, is_active, owner_id, base_nightly_cents, min_nights, turnaround_days, security_deposit_cents)
     VALUES ('test-rv','Test RV',2020,'Make','Model',true,$1,20000,2,0,0) RETURNING id`, [owner!.id]))!.id;
  const mk = async (email: string, role = "customer") => (await one<{ id: string }>("INSERT INTO users(email, name, role) VALUES ($1,$1,$2) RETURNING id", [email, role]))!.id;
  guestA = await mk("a@example.test"); guestB = await mk("b@example.test"); adminId = await mk("admin@example.test", "admin");
});
beforeEach(reset);
afterAll(async () => { await pool.end(); });

const req = (customerId: string, start: string, end: string) => createBookingRequest({ vehicleId, customerId, start, end, guests: 2 });

describe("double-booking prevention", () => {
  it("database exclusion constraint rejects overlapping active occupancy", async () => {
    const ins = (a: number, b: number) => q("INSERT INTO occupancy(vehicle_id, period, kind, label) VALUES ($1, daterange($2::date,$3::date,'[)'), 'blocked', 'x')", [vehicleId, d(a), d(b)]);
    await ins(30, 34);
    await expect(ins(33, 37)).rejects.toMatchObject({ code: "23P01" });
    // Same-day turnover (checkout day = next pickup day) is allowed with turnaround 0.
    await ins(34, 37);
  });

  it("only one of many simultaneous requests for the same dates succeeds", async () => {
    const guests = [guestA, guestB, guestA, guestB, guestA, guestB, guestA, guestB];
    const results = await Promise.allSettled(guests.map((g) => req(g, d(69), d(73))));
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(7);
    for (const f of failed) expect(f.reason).toBeInstanceOf(BookingError);
    const n = await one<{ n: number }>("SELECT count(*)::int n FROM occupancy WHERE active");
    expect(n!.n).toBe(1);
  });

  it("partially overlapping requests are rejected, adjacent ones accepted", async () => {
    await req(guestA, d(100), d(104));
    await expect(req(guestB, d(103), d(106))).rejects.toBeInstanceOf(BookingError);
    await expect(req(guestB, d(98), d(101))).rejects.toBeInstanceOf(BookingError);
    await expect(req(guestB, d(104), d(106))).resolves.toBeTruthy();
    await expect(req(guestB, d(98), d(100))).resolves.toBeTruthy();
  });

  it("expired holds no longer block the dates", async () => {
    const b = await req(guestA, d(131), d(135));
    await q("UPDATE occupancy SET expires_at = now() - interval '1 minute' WHERE booking_id=$1", [b.id]);
    await expect(req(guestB, d(131), d(135))).resolves.toBeTruthy();
  });

  it("declining or cancelling frees the dates", async () => {
    const b = await req(guestA, d(161), d(165));
    await declineBooking(b.id, adminId, "test");
    const c = await req(guestB, d(161), d(165));
    await cancelBooking(c.id, guestB, "plans changed", true);
    await expect(req(guestA, d(161), d(165))).resolves.toBeTruthy();
  });

  it("a customer cannot cancel someone else's booking", async () => {
    const b = await req(guestA, d(192), d(196));
    await expect(cancelBooking(b.id, guestB, "x", true)).rejects.toThrow(/Not allowed/);
  });
});

describe("payments", () => {
  async function approved(start = d(213), end = d(217)) {
    const b = await req(guestA, start, end);
    await approveBooking(b.id, adminId);
    return b;
  }

  it("reuses the open checkout instead of creating a duplicate", async () => {
    const b = await approved();
    const [u1, u2] = await Promise.all([startCheckout(b.id, "reservation", guestA, "a@example.test"), startCheckout(b.id, "reservation", guestA, "a@example.test")]);
    expect(u1).toBe(u2);
    const n = await one<{ n: number }>("SELECT count(*)::int n FROM payments WHERE booking_id=$1", [b.id]);
    expect(n!.n).toBe(1);
  });

  it("refuses checkout for another customer's booking", async () => {
    const b = await approved();
    await expect(startCheckout(b.id, "reservation", guestB, "b@example.test")).rejects.toBeInstanceOf(PaymentError);
  });

  it("settlement is idempotent, verifies the amount and confirms the booking", async () => {
    const b = await approved();
    const url = await startCheckout(b.id, "reservation", guestA, "a@example.test");
    const pid = url.split("/").pop()!;
    const p = await one<{ amount_cents: number }>("SELECT amount_cents FROM payments WHERE id=$1", [pid]);
    await expect(tx((c) => settlePayment(c, pid, { amountCents: p!.amount_cents - 1 }))).rejects.toThrow(/mismatch/);
    const first = await completeSimulatedPayment(pid, guestA);
    const second = await completeSimulatedPayment(pid, guestA);
    expect(first.changed).toBe(true);
    expect(second.changed).toBe(false);
    const bk = await one<{ status: string }>("SELECT status FROM bookings WHERE id=$1", [b.id]);
    expect(bk!.status).toBe("confirmed");
    const occ = await one<{ kind: string; expires_at: string | null }>("SELECT kind, expires_at FROM occupancy WHERE booking_id=$1 AND active", [b.id]);
    expect(occ).toEqual({ kind: "confirmed", expires_at: null });
    // One in-app record + one delivery (email fallback, no push devices in tests) — and no duplicates on replay.
    const notes = await q<{ channel: string; n: number }>("SELECT channel, count(*)::int n FROM notifications WHERE booking_id=$1 AND audience='owner' AND subject LIKE 'Payment received%' GROUP BY channel ORDER BY channel", [b.id]);
    expect(notes).toEqual([{ channel: "email", n: 1 }, { channel: "in_app", n: 1 }]);
  });

  it("processes each Stripe webhook event id at most once", async () => {
    const b = await approved();
    const url = await startCheckout(b.id, "reservation", guestA, "a@example.test");
    const pid = url.split("/").pop()!;
    const amount = (await one<{ amount_cents: number }>("SELECT amount_cents FROM payments WHERE id=$1", [pid]))!.amount_cents;
    await q("UPDATE payments SET checkout_session_id='cs_test_1' WHERE id=$1", [pid]);
    const evt = { id: "evt_test_1", type: "checkout.session.completed", data: { object: { id: "cs_test_1", payment_status: "paid", amount_total: amount, payment_intent: "pi_test_1" } } } as unknown as Stripe.Event;
    await handleStripeEvent(evt);
    await handleStripeEvent(evt);
    const rows = await one<{ n: number }>("SELECT count(*)::int n FROM webhook_events WHERE id='evt_test_1'");
    expect(rows!.n).toBe(1);
    const p = await one<{ status: string; payment_intent_id: string }>("SELECT status, payment_intent_id FROM payments WHERE id=$1", [pid]);
    expect(p).toEqual({ status: "succeeded", payment_intent_id: "pi_test_1" });
    // A tampered amount in a different event is rejected and rolled back (Stripe will retry; nothing is marked paid).
    const b2 = await approved(d(232), d(236));
    const pid2 = (await startCheckout(b2.id, "reservation", guestA, "a@example.test")).split("/").pop()!;
    await q("UPDATE payments SET checkout_session_id='cs_test_2' WHERE id=$1", [pid2]);
    await expect(handleStripeEvent({ id: "evt_test_2", type: "checkout.session.completed", data: { object: { id: "cs_test_2", payment_status: "paid", amount_total: 1, payment_intent: "pi_x" } } } as unknown as Stripe.Event)).rejects.toThrow();
    expect((await one<{ status: string }>("SELECT status FROM payments WHERE id=$1", [pid2]))!.status).toBe("pending");
    expect((await one<{ n: number }>("SELECT count(*)::int n FROM webhook_events WHERE id='evt_test_2'"))!.n).toBe(0);
  });

  it("only one pending payment per booking and purpose is possible at the database level", async () => {
    const b = await approved();
    await q("INSERT INTO payments(booking_id, purpose, provider, status, amount_cents, idempotency_key) VALUES ($1,'reservation','simulated','pending',100,'k1')", [b.id]);
    await expect(q("INSERT INTO payments(booking_id, purpose, provider, status, amount_cents, idempotency_key) VALUES ($1,'reservation','simulated','pending',100,'k2')", [b.id]))
      .rejects.toMatchObject({ code: "23505" });
  });
});

describe("live-payment interlock", () => {
  const saved = { ...process.env };
  afterAll(() => { process.env = saved; });
  it("refuses live Stripe keys unless explicitly enabled on a live site", () => {
    process.env.PAYMENTS_MODE = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_live_dummy";
    process.env.SITE_MODE = "preview";
    process.env.ALLOW_LIVE_PAYMENTS = "yes";
    expect(() => assertPaymentsAllowed()).toThrow(/Live payments are not enabled/);
    process.env.SITE_MODE = "live";
    delete process.env.ALLOW_LIVE_PAYMENTS;
    expect(() => assertPaymentsAllowed()).toThrow(/Live payments are not enabled/);
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    process.env.SITE_MODE = "preview";
    expect(() => assertPaymentsAllowed()).not.toThrow();
    process.env.PAYMENTS_MODE = "simulated";
    process.env.SITE_MODE = "live";
    expect(() => assertPaymentsAllowed()).toThrow(/Simulated payments are disabled/);
  });
});

describe("launch interlock", () => {
  const saved = process.env.SITE_MODE;
  afterAll(() => { process.env.SITE_MODE = saved; });
  it("refuses real booking requests on the live site until the owner has approved pricing, policies, agreement and RV details", async () => {
    process.env.SITE_MODE = "live";
    await expect(req(guestA, d(250), d(254))).rejects.toThrow(/opens soon/);
    await q("INSERT INTO settings(key, value) VALUES ('site', '{\"pricingConfirmed\": true}'), ('booking', '{\"policiesApproved\": true}') ON CONFLICT (key) DO UPDATE SET value = settings.value || EXCLUDED.value");
    await q("UPDATE vehicles SET data_verified = true WHERE id=$1", [vehicleId]);
    await expect(req(guestA, d(250), d(254))).rejects.toThrow(/opens soon/); // still no approved agreement
    await q("INSERT INTO agreement_templates(name, version, body, status) VALUES ('T', 1, 'x', 'approved')");
    await expect(req(guestA, d(250), d(254))).rejects.toThrow(/opens soon/); // policies/terms/privacy pages still drafts
    await q("INSERT INTO content_blocks(key, value) VALUES ('page.policies.approved','yes'),('page.terms.approved','yes'),('page.privacy.approved','yes') ON CONFLICT (key) DO UPDATE SET value='yes'");
    await expect(req(guestA, d(250), d(254))).rejects.toThrow(/opens soon/); // owner's online-booking switch still off
    await q("UPDATE settings SET value = value || '{\"directBookingEnabled\": true}' WHERE key='booking'");
    await expect(req(guestA, d(250), d(254))).resolves.toBeTruthy();
    process.env.SITE_MODE = "preview";
    await q("DELETE FROM agreement_templates; DELETE FROM settings; DELETE FROM content_blocks WHERE key LIKE 'page.%.approved'; UPDATE vehicles SET data_verified=false");
  });
});

describe("cookie security", () => {
  const saved = { ...process.env };
  afterAll(() => { process.env = saved; });
  it("HTTP-preview exception never applies to a live site", async () => {
    const { secureCookies } = await import("@/lib/auth");
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production"; env.ALLOW_HTTP_PREVIEW = "yes";
    env.SITE_MODE = "preview"; expect(secureCookies()).toBe(false);
    env.SITE_MODE = "live"; expect(secureCookies()).toBe(true);
    delete env.ALLOW_HTTP_PREVIEW; env.SITE_MODE = "preview"; expect(secureCookies()).toBe(true);
  });
});

describe("calendar price overrides", () => {
  afterAll(async () => { await q("DELETE FROM nightly_prices"); });
  it("new quotes use the override; existing requests keep their stored price; a stale quote is refused", async () => {
    const v = await getVehicle(vehicleId);
    const before = await buildQuote(v!, { start: d(60), end: d(63) });
    expect(before.rentalCents).toBe(3 * 20000);
    const booked = await req(guestA, d(60), d(63));
    expect(booked.total_cents).toBe(before.totalCents);

    await q("INSERT INTO nightly_prices(vehicle_id, night, price_cents) VALUES ($1,$2,25000),($1,$3,25000)", [vehicleId, d(61), d(71)]);
    const after = await buildQuote(v!, { start: d(70), end: d(73) });
    expect(after.nightly.map((n) => n.cents)).toEqual([20000, 25000, 20000]);
    expect(after.lines.some((l) => l.label === "Special nightly rate")).toBe(true);

    // The request made before the change still holds its original total.
    const stored = await one<{ total_cents: number }>("SELECT total_cents FROM bookings WHERE id=$1", [booked.id]);
    expect(stored!.total_cents).toBe(before.totalCents);

    // A guest who saw the old total is told about the change instead of being charged a different amount silently.
    await expect(createBookingRequest({ vehicleId, customerId: guestB, start: d(70), end: d(73), guests: 2, expectedTotalCents: 3 * 20000 })).rejects.toThrow(/price for these dates changed/);
    await expect(createBookingRequest({ vehicleId, customerId: guestB, start: d(70), end: d(73), guests: 2, expectedTotalCents: after.totalCents })).resolves.toBeTruthy();
  });
});

describe("owner changes to an existing booking", () => {
  const confirm = async (id: string) => q("UPDATE bookings SET status='confirmed' WHERE id=$1", [id]);
  it("adds and removes an add-on after confirmation; the total and itemization follow", async () => {
    const b = await req(guestA, d(40), d(43)); // 3 nights × $200
    await confirm(b.id);
    const r = await addBookingCharge(b.id, adminId, { label: "Burning Man cleaning fee", amountCents: 200000, kind: "extra" });
    expect(r.total).toBe(60000 + 200000);
    const row = await one<{ total_cents: number; quote: { lines: { label: string; added?: boolean; id?: string }[]; totalCents: number } }>("SELECT total_cents, quote FROM bookings WHERE id=$1", [b.id]);
    expect(row!.total_cents).toBe(260000);
    expect(row!.quote.totalCents).toBe(260000);
    const line = row!.quote.lines.find((l) => l.added)!;
    expect(line.label).toBe("Burning Man cleaning fee");
    await addBookingCharge(b.id, adminId, { label: "Loyalty credit", amountCents: -5000, kind: "discount" });
    expect((await removeBookingCharge(b.id, adminId, line.id!)).total).toBe(55000);
    await expect(addBookingCharge(b.id, adminId, { label: "Too big", amountCents: -100000, kind: "discount" })).rejects.toBeInstanceOf(BookingError);
  });

  it("reprices new dates and pets at current rates, keeps added charges, and moves the calendar hold", async () => {
    const b = await req(guestA, d(50), d(53));
    await confirm(b.id);
    await q("UPDATE occupancy SET kind='confirmed', expires_at=NULL WHERE booking_id=$1", [b.id]);
    await addBookingCharge(b.id, adminId, { label: "Cleaning", amountCents: 10000, kind: "extra" });
    const r = await modifyBooking(b.id, adminId, { start: d(50), end: d(55), reprice: true });
    expect(r.total).toBe(5 * 20000 + 10000);
    const occ = await one<{ upper: string }>("SELECT upper(period)::text upper FROM occupancy WHERE booking_id=$1 AND active", [b.id]);
    expect(occ!.upper).toBe(d(55));
    // the old nights are free again for someone else, the new ones are not
    await expect(req(guestB, d(54), d(57))).rejects.toBeInstanceOf(BookingError);
    // an owner-set total is shown as an adjustment so the lines still add up
    const t = await modifyBooking(b.id, adminId, { start: d(50), end: d(55), reprice: false, newTotalCents: 99000 });
    expect(t.total).toBe(99000);
    const row = await one<{ quote: { lines: { amountCents: number; label: string }[] } }>("SELECT quote FROM bookings WHERE id=$1", [b.id]);
    expect(row!.quote.lines.reduce((s, l) => s + l.amountCents, 0)).toBe(99000);
    expect(row!.quote.lines.some((l) => l.label === "Owner adjustment")).toBe(true);
  });

  it("refuses to move a booking onto taken dates", async () => {
    const a = await req(guestA, d(80), d(83));
    await req(guestB, d(84), d(87));
    await expect(modifyBooking(a.id, adminId, { start: d(80), end: d(85), reprice: true })).rejects.toBeInstanceOf(BookingError);
  });
});
