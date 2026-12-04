import "server-only";
import Stripe from "stripe";
import type { PoolClient } from "pg";
import { isUniqueViolation, one, q, tx, pool, type Db } from "./db";
import { confirmBooking, paidCents, type Booking } from "./booking";
import { notifyCustomer, notifyOwner } from "./notify";
import { audit } from "./audit";
import { appUrl, siteMode } from "./settings";
import { usd } from "./money";

export type PaymentPurpose = "reservation" | "balance" | "full" | "deposit_hold" | "deposit_charge" | "damage" | "extra_charge" | "manual";
export type Payment = {
  id: string; booking_id: string; purpose: PaymentPurpose; provider: string; status: string; amount_cents: number;
  refunded_cents: number; captured_cents: number | null; checkout_session_id: string | null; payment_intent_id: string | null;
  checkout_url: string | null; checkout_expires_at: string | null; authorization_expires_at: string | null; paid_at: string | null;
  created_at: string; note: string | null;
};

export class PaymentError extends Error {}

export function paymentsMode(): "stripe" | "simulated" {
  return process.env.PAYMENTS_MODE === "stripe" ? "stripe" : "simulated";
}

/** Hard safety interlock: live keys are refused unless the owner explicitly enabled live payments AND the site is live. */
export function assertPaymentsAllowed() {
  if (paymentsMode() === "simulated") {
    if (siteMode() === "live") throw new PaymentError("Simulated payments are disabled on the live site.");
    return;
  }
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  if (!key) throw new PaymentError("Stripe is not configured.");
  if (key.startsWith("sk_live_") || key.startsWith("rk_live_")) {
    if (process.env.ALLOW_LIVE_PAYMENTS !== "yes" || siteMode() !== "live") throw new PaymentError("Live payments are not enabled. Owner approval is required.");
  }
}

let _stripe: Stripe | null = null;
export function stripe(): Stripe {
  if (!_stripe) _stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "sk_test_missing");
  return _stripe;
}

export async function listPayments(bookingId: string, db: Db = pool) {
  return q<Payment>("SELECT * FROM payments WHERE booking_id=$1 ORDER BY created_at", [bookingId], db);
}

/** Amount the customer owes for a given purpose right now. */
export async function amountFor(b: Booking, purpose: PaymentPurpose, db: Db = pool): Promise<number> {
  const paid = await paidCents(b.id, db);
  if (purpose === "reservation") return paid > 0 ? 0 : b.reservation_payment_cents;
  if (purpose === "balance" || purpose === "full") return Math.max(0, b.total_cents - paid);
  if (purpose === "deposit_hold" || purpose === "deposit_charge") {
    const existing = await one<{ n: number }>("SELECT count(*)::int n FROM payments WHERE booking_id=$1 AND purpose IN ('deposit_hold','deposit_charge') AND status IN ('authorized','succeeded','partially_refunded')", [b.id], db);
    return existing?.n ? 0 : b.deposit_cents;
  }
  return 0;
}

const PURPOSE_LABEL: Record<string, string> = {
  reservation: "Reservation payment", balance: "Remaining balance", full: "Rental payment (paid in full)",
  deposit_hold: "Refundable security deposit (authorization hold)", deposit_charge: "Refundable security deposit",
};

/**
 * Start (or resume) a checkout for a booking. Duplicate prevention:
 *  - a partial unique index allows only ONE pending payment per booking+purpose,
 *  - an open, unexpired checkout is reused instead of creating a second one,
 *  - Stripe calls carry an idempotency key derived from the payment row.
 */
export async function startCheckout(bookingId: string, purpose: PaymentPurpose, userId: string, email: string): Promise<string> {
  assertPaymentsAllowed();
  return tx(async (c) => {
    const b = await one<Booking>("SELECT * FROM bookings WHERE id=$1 FOR UPDATE", [bookingId], c);
    if (!b || b.customer_id !== userId) throw new PaymentError("Booking not found.");
    const allowedStatus = purpose === "reservation" || purpose === "full" ? ["approved"] : ["confirmed", "in_progress"];
    if (!allowedStatus.includes(b.status)) throw new PaymentError(purpose === "reservation" ? "This booking is not awaiting payment." : "Payment is not available for this booking yet.");
    if (purpose === "reservation" && b.reservation_payment_cents >= b.total_cents) purpose = "full";

    const pending = await one<Payment>("SELECT * FROM payments WHERE booking_id=$1 AND purpose=$2 AND status='pending' FOR UPDATE", [bookingId, purpose], c);
    if (pending) {
      if (pending.checkout_url && pending.checkout_expires_at && new Date(pending.checkout_expires_at) > new Date(Date.now() + 60_000)) return pending.checkout_url;
      await q("UPDATE payments SET status='expired', updated_at=now() WHERE id=$1", [pending.id], c);
      if (pending.provider === "stripe" && pending.checkout_session_id) await stripe().checkout.sessions.expire(pending.checkout_session_id).catch(() => {});
    }
    const amount = await amountFor(b, purpose, c);
    if (amount <= 0) throw new PaymentError("Nothing is due for this payment.");
    const attempt = await one<{ n: number }>("SELECT count(*)::int n FROM payments WHERE booking_id=$1 AND purpose=$2", [bookingId, purpose], c);
    const idem = `${bookingId}:${purpose}:${(attempt?.n ?? 0) + 1}`;
    const expires = new Date(Date.now() + 30 * 60_000);
    const provider = paymentsMode();
    const p = await one<Payment>(
      `INSERT INTO payments(booking_id, purpose, provider, status, amount_cents, idempotency_key, checkout_expires_at)
       VALUES ($1,$2,$3,'pending',$4,$5,$6) RETURNING *`, [bookingId, purpose, provider, amount, idem, expires], c);
    if (!p) throw new Error("payment insert failed");

    let url: string;
    if (provider === "simulated") {
      url = `/pay/simulated/${p.id}`;
      await q("UPDATE payments SET checkout_url=$2 WHERE id=$1", [p.id, url], c);
    } else {
      const manualCapture = purpose === "deposit_hold";
      const session = await stripe().checkout.sessions.create({
        mode: "payment",
        customer_email: email,
        client_reference_id: b.id,
        line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: amount, product_data: { name: `${PURPOSE_LABEL[purpose] ?? purpose} — ${b.ref}` } } }],
        payment_intent_data: { capture_method: manualCapture ? "manual" : "automatic", metadata: { payment_id: p.id, booking_id: b.id, purpose } },
        metadata: { payment_id: p.id, booking_id: b.id, purpose },
        success_url: `${appUrl()}/account/bookings/${b.id}?paid=1`,
        cancel_url: `${appUrl()}/account/bookings/${b.id}?cancelled=1`,
        expires_at: Math.floor(expires.getTime() / 1000),
      }, { idempotencyKey: idem });
      url = session.url!;
      await q("UPDATE payments SET checkout_session_id=$2, checkout_url=$3 WHERE id=$1", [p.id, session.id, url], c);
    }
    await q("INSERT INTO analytics_events(name, path, visitor_hash, booking_id, value_cents) VALUES ('checkout_started', $1, 'server', $2, $3)", [`/account/bookings/${b.id}`, b.id, amount], c);
    return url;
  });
}

/**
 * Mark a pending payment as paid/authorized. Idempotent: only a 'pending' row transitions, so replays are no-ops.
 * Verifies the amount matches what we asked for.
 */
export async function settlePayment(c: PoolClient, paymentId: string, info: { amountCents: number; paymentIntentId?: string | null; authorized?: boolean; authorizationExpiresAt?: Date | null }) {
  const p = await one<Payment>("SELECT * FROM payments WHERE id=$1 FOR UPDATE", [paymentId], c);
  if (!p) throw new PaymentError("Unknown payment");
  if (p.status !== "pending" && p.status !== "expired") return { changed: false, payment: p };
  if (info.amountCents !== p.amount_cents) {
    await audit(null, "payment.amount_mismatch", "payment", p.id, { expected: p.amount_cents, got: info.amountCents }, null, c);
    throw new PaymentError("Amount mismatch");
  }
  const status = info.authorized ? "authorized" : "succeeded";
  const updated = await one<Payment>(
    `UPDATE payments SET status=$2, payment_intent_id=coalesce($3, payment_intent_id), paid_at=now(), authorization_expires_at=$4, updated_at=now()
      WHERE id=$1 RETURNING *`, [p.id, status, info.paymentIntentId ?? null, info.authorizationExpiresAt ?? null], c);
  await q("INSERT INTO booking_events(booking_id, type, message) VALUES ($1,'payment',$2)", [p.booking_id, `${PURPOSE_LABEL[p.purpose] ?? p.purpose}: ${usd(p.amount_cents)} ${status}`], c);
  let conflict = false;
  if (p.purpose === "reservation" || p.purpose === "full") {
    const r = await confirmBooking(p.booking_id, c);
    conflict = r.conflict;
  }
  await q("INSERT INTO analytics_events(name, path, visitor_hash, booking_id, value_cents) VALUES ('payment_completed', '/payments', 'server', $1, $2)", [p.booking_id, p.amount_cents], c);
  return { changed: true, payment: updated!, conflict };
}

async function afterSettle(paymentId: string, conflict: boolean) {
  const row = await one<{ booking_id: string; ref: string; customer_id: string | null; amount_cents: number; purpose: string }>(
    "SELECT p.booking_id, b.ref, b.customer_id, p.amount_cents, p.purpose FROM payments p JOIN bookings b ON b.id=p.booking_id WHERE p.id=$1", [paymentId]);
  if (!row) return;
  const label = PURPOSE_LABEL[row.purpose] ?? row.purpose;
  await notifyOwner({
    subject: conflict ? `⚠ Payment received but dates conflict — ${row.ref}` : `Payment received — ${row.ref}`,
    body: conflict ? `${usd(row.amount_cents)} was paid for ${row.ref}, but the dates are no longer free. Please review and refund or move the booking.` : `${label}: ${usd(row.amount_cents)} for booking ${row.ref}.`,
    url: `/admin/bookings/${row.booking_id}`, bookingId: row.booking_id, dedupeKey: `paid:${paymentId}`,
  });
  await notifyCustomer(row.customer_id, {
    subject: conflict ? `We received your payment for ${row.ref}` : `Payment confirmed — ${row.ref}`,
    body: conflict ? "Thank you. We received your payment, but we need to review your dates. We'll contact you shortly — if we can't honor the booking you'll receive a full refund." : `Thank you! We received ${usd(row.amount_cents)} (${label}). You can view your booking details any time in your account.`,
    url: `/account/bookings/${row.booking_id}`, bookingId: row.booking_id, dedupeKey: `paid-customer:${paymentId}`,
  });
}

/** Simulated checkout (development only). Goes through the same settlement path as the Stripe webhook. */
export async function completeSimulatedPayment(paymentId: string, userId: string) {
  if (paymentsMode() !== "simulated" || siteMode() === "live") throw new PaymentError("Simulated payments are disabled.");
  const res = await tx(async (c) => {
    const p = await one<Payment & { customer_id: string }>("SELECT p.*, b.customer_id FROM payments p JOIN bookings b ON b.id=p.booking_id WHERE p.id=$1", [paymentId], c);
    if (!p || p.customer_id !== userId) throw new PaymentError("Payment not found.");
    return settlePayment(c, paymentId, { amountCents: p.amount_cents, paymentIntentId: `sim_pi_${paymentId.slice(0, 8)}`, authorized: p.purpose === "deposit_hold", authorizationExpiresAt: p.purpose === "deposit_hold" ? new Date(Date.now() + 7 * 86400_000) : null });
  });
  if (res.changed) await afterSettle(paymentId, !!res.conflict);
  return res;
}

/** Stripe webhook dispatcher. Each event id is processed at most once (webhook_events PK). */
export async function handleStripeEvent(event: Stripe.Event) {
  let settled: { id: string; conflict: boolean } | null = null;
  await tx(async (c) => {
    try {
      await q("INSERT INTO webhook_events(id, provider, type) VALUES ($1,'stripe',$2)", [event.id, event.type], c);
    } catch (e) {
      if (isUniqueViolation(e)) return; // duplicate delivery
      throw e;
    }
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const s = event.data.object as Stripe.Checkout.Session;
        const p = await one<Payment>("SELECT * FROM payments WHERE checkout_session_id=$1", [s.id], c);
        if (!p) return;
        const piId = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? null;
        if (p.purpose === "deposit_hold") {
          // Manual-capture sessions complete with payment_status 'unpaid' and a PI in requires_capture.
          const pi = piId ? await stripe().paymentIntents.retrieve(piId) : null;
          if (pi?.status !== "requires_capture") return;
          const r = await settlePayment(c, p.id, { amountCents: pi.amount, paymentIntentId: pi.id, authorized: true, authorizationExpiresAt: new Date(Date.now() + 7 * 86400_000) });
          if (r.changed) settled = { id: p.id, conflict: false };
        } else {
          if (s.payment_status !== "paid") return; // async methods settle later
          const r = await settlePayment(c, p.id, { amountCents: s.amount_total ?? -1, paymentIntentId: piId });
          if (r.changed) settled = { id: p.id, conflict: !!r.conflict };
        }
        return;
      }
      case "checkout.session.expired": {
        const s = event.data.object as Stripe.Checkout.Session;
        await q("UPDATE payments SET status='expired', updated_at=now() WHERE checkout_session_id=$1 AND status='pending'", [s.id], c);
        return;
      }
      case "checkout.session.async_payment_failed": {
        const s = event.data.object as Stripe.Checkout.Session;
        await q("UPDATE payments SET status='failed', updated_at=now() WHERE checkout_session_id=$1 AND status='pending'", [s.id], c);
        return;
      }
      case "charge.refunded": {
        const ch = event.data.object as Stripe.Charge;
        const piId = typeof ch.payment_intent === "string" ? ch.payment_intent : ch.payment_intent?.id;
        if (!piId) return;
        await q(
          `UPDATE payments SET refunded_cents=$2, status=CASE WHEN $2 >= coalesce(captured_cents, amount_cents) THEN 'refunded' ELSE 'partially_refunded' END, updated_at=now()
            WHERE payment_intent_id=$1`, [piId, ch.amount_refunded], c);
        return;
      }
      case "payment_intent.canceled": {
        const pi = event.data.object as Stripe.PaymentIntent;
        await q("UPDATE payments SET status='cancelled', updated_at=now() WHERE payment_intent_id=$1 AND status IN ('authorized','pending')", [pi.id], c);
        return;
      }
    }
  });
  if (settled) {
    const s = settled as { id: string; conflict: boolean };
    await afterSettle(s.id, s.conflict);
  }
}

// ---------------- Owner operations ----------------
export async function refundPayment(paymentId: string, amountCents: number, reason: string, adminId: string) {
  const p = await one<Payment>("SELECT * FROM payments WHERE id=$1", [paymentId]);
  if (!p) throw new PaymentError("Payment not found");
  if (!["succeeded", "partially_refunded"].includes(p.status)) throw new PaymentError("Only completed payments can be refunded.");
  const refundable = (p.captured_cents ?? p.amount_cents) - p.refunded_cents;
  if (amountCents <= 0 || amountCents > refundable) throw new PaymentError(`Refund must be between $0.01 and ${usd(refundable)}.`);
  const n = await one<{ n: number }>("SELECT count(*)::int n FROM refunds WHERE payment_id=$1", [paymentId]);
  let providerId: string | null = null;
  if (p.provider === "stripe") {
    assertPaymentsAllowed();
    if (!p.payment_intent_id) throw new PaymentError("Missing payment intent");
    const r = await stripe().refunds.create({ payment_intent: p.payment_intent_id, amount: amountCents, metadata: { payment_id: p.id, reason } }, { idempotencyKey: `refund:${p.id}:${(n?.n ?? 0) + 1}:${amountCents}` });
    providerId = r.id;
  } else if (p.provider === "simulated") {
    providerId = `sim_re_${Date.now()}`;
  }
  await tx(async (c) => {
    await q("INSERT INTO refunds(payment_id, amount_cents, reason, provider_refund_id, status, created_by) VALUES ($1,$2,$3,$4,'succeeded',$5)", [p.id, amountCents, reason || null, providerId, adminId], c);
    await q(
      `UPDATE payments SET refunded_cents = refunded_cents + $2,
         status = CASE WHEN refunded_cents + $2 >= coalesce(captured_cents, amount_cents) THEN 'refunded' ELSE 'partially_refunded' END, updated_at=now() WHERE id=$1`,
      [p.id, amountCents], c);
    await q("INSERT INTO booking_events(booking_id, type, message, actor_id) VALUES ($1,'refund',$2,$3)", [p.booking_id, `Refund ${usd(amountCents)}${reason ? ` — ${reason}` : ""}`, adminId], c);
    await audit(adminId, "payment.refund", "payment", p.id, { amountCents, reason }, null, c);
  });
  const b = await one<{ customer_id: string | null; ref: string }>("SELECT customer_id, ref FROM bookings WHERE id=$1", [p.booking_id]);
  await notifyCustomer(b?.customer_id ?? null, { subject: `Refund issued — ${b?.ref}`, body: `A refund of ${usd(amountCents)} has been issued to your original payment method. Banks typically take 5–10 business days to post refunds.`, url: `/account/bookings/${p.booking_id}`, bookingId: p.booking_id });
}

/** Security deposit authorization: capture part/all (damage) or release. */
export async function captureDeposit(paymentId: string, amountCents: number, adminId: string) {
  const p = await one<Payment>("SELECT * FROM payments WHERE id=$1", [paymentId]);
  if (!p || p.status !== "authorized") throw new PaymentError("No active deposit authorization.");
  if (amountCents <= 0 || amountCents > p.amount_cents) throw new PaymentError("Invalid capture amount.");
  if (p.provider === "stripe") {
    assertPaymentsAllowed();
    await stripe().paymentIntents.capture(p.payment_intent_id!, { amount_to_capture: amountCents }, { idempotencyKey: `capture:${p.id}` });
  }
  await q("UPDATE payments SET status='succeeded', captured_cents=$2, updated_at=now() WHERE id=$1", [p.id, amountCents]);
  await q("INSERT INTO booking_events(booking_id, type, message, actor_id) VALUES ($1,'deposit',$2,$3)", [p.booking_id, `Deposit captured: ${usd(amountCents)} (remainder released)`, adminId]);
  await audit(adminId, "deposit.capture", "payment", p.id, { amountCents });
}

export async function releaseDeposit(paymentId: string, adminId: string) {
  const p = await one<Payment>("SELECT * FROM payments WHERE id=$1", [paymentId]);
  if (!p || p.status !== "authorized") throw new PaymentError("No active deposit authorization.");
  if (p.provider === "stripe") {
    assertPaymentsAllowed();
    await stripe().paymentIntents.cancel(p.payment_intent_id!, {}, { idempotencyKey: `release:${p.id}` });
  }
  await q("UPDATE payments SET status='cancelled', updated_at=now() WHERE id=$1", [p.id]);
  await q("INSERT INTO booking_events(booking_id, type, message, actor_id) VALUES ($1,'deposit','Deposit authorization released',$2)", [p.booking_id, adminId]);
  await audit(adminId, "deposit.release", "payment", p.id);
}

/** Record an offline payment (cash, check, Zelle) — e.g. for manual/marketplace bookings. */
export async function recordManualPayment(bookingId: string, amountCents: number, provider: "cash" | "check" | "zelle" | "other", note: string, adminId: string) {
  if (amountCents <= 0) throw new PaymentError("Amount must be positive.");
  await tx(async (c) => {
    await q(
      `INSERT INTO payments(booking_id, purpose, provider, status, amount_cents, idempotency_key, note, created_by, paid_at)
       VALUES ($1,'manual',$2,'succeeded',$3,$4,$5,$6, now())`,
      [bookingId, provider, amountCents, `manual:${bookingId}:${Date.now()}`, note || null, adminId], c);
    await q("INSERT INTO booking_events(booking_id, type, message, actor_id) VALUES ($1,'payment',$2,$3)", [bookingId, `Manual ${provider} payment ${usd(amountCents)}`, adminId], c);
    await audit(adminId, "payment.manual", "booking", bookingId, { amountCents, provider, note }, null, c);
  });
}
