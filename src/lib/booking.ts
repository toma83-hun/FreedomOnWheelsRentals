import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { isExclusionViolation, one, q, tx, type Db, pool } from "./db";
import { addDays, diffDays, todayLA } from "./dates";
import { allInPrice, calculateQuote, type AllInPrice, type Extra, type Fee, type NightlyOverride, type Promo, type Quote, type QuoteInput, type QuoteLine, type RateRule, type Tax, type VehiclePricing } from "./pricing";
import { getSettings } from "./settings";
import { audit } from "./audit";
import { randomBytes } from "node:crypto";

export type MarketplaceRatingT = { source: string; score: number; count: number; asOf: string };
export type MarketplaceReviewT = { source: string; author: string; date: string; rating: number; text: string };
export type Vehicle = VehiclePricing & {
  slug: string; name: string; year: number | null; make: string | null; model: string | null;
  vehicle_class: string | null; length_ft: string | null; sleeps: number | null; seatbelts: number | null;
  tagline: string | null; description: string; specs: Record<string, string>; amenities: string[];
  included_equipment: string[]; rules: Record<string, unknown>; is_active: boolean; data_verified: boolean;
  turnaround_days: number; seo_title: string | null;
  /** Rating from a marketplace, shown with plain-text attribution only (no link, no logo). */
  marketplace_ratings: MarketplaceRatingT[];
  /** Guest reviews quoted from a marketplace, always shown with their source. */
  marketplace_reviews: MarketplaceReviewT[]; seo_description: string | null; sort_order: number; owner_id: string | null;
};

export type BookingStatus = "requested" | "approved" | "confirmed" | "in_progress" | "completed" | "declined" | "cancelled" | "expired";
export type Booking = {
  id: string; ref: string; vehicle_id: string; customer_id: string | null; source: string; status: BookingStatus;
  start_date: string; end_date: string; guests: number | null; pets: boolean; pet_count: number; delivery_requested: boolean;
  delivery_address: string | null; customer_message: string | null; internal_notes: string | null; quote: Quote;
  total_cents: number; deposit_cents: number; reservation_payment_cents: number; balance_due_date: string | null;
  hold_expires_at: string | null; payment_due_at: string | null; external_ref: string | null; created_at: string;
  pickup_time: string | null; return_time: string | null; cancellation_reason: string | null;
};

export class BookingError extends Error {}

export async function getVehicleBySlug(slug: string, db: Db = pool) {
  return one<Vehicle>("SELECT * FROM vehicles WHERE slug = $1", [slug], db);
}
export async function getVehicle(id: string, db: Db = pool) {
  return one<Vehicle>("SELECT * FROM vehicles WHERE id = $1", [id], db);
}
export async function listActiveVehicles() {
  return q<Vehicle>("SELECT * FROM vehicles WHERE is_active ORDER BY sort_order, name");
}

export async function loadPricingData(vehicleId: string, db: Db = pool) {
  // Sequential on purpose: a transaction client runs one query at a time anyway (parallel calls on one
  // client are deprecated in pg), and on the pool it uses 1 connection per quote instead of 4.
  const rules = await q<RateRule>("SELECT * FROM rate_rules WHERE (vehicle_id = $1 OR vehicle_id IS NULL) AND is_active", [vehicleId], db);
  const fees = await q<Fee>("SELECT *, starts_on::text AS starts_on, ends_on::text AS ends_on FROM fees WHERE (vehicle_id = $1 OR vehicle_id IS NULL) AND is_active ORDER BY sort_order", [vehicleId], db);
  const extras = await q<Extra>("SELECT * FROM extras WHERE (vehicle_id = $1 OR vehicle_id IS NULL) AND is_active ORDER BY sort_order", [vehicleId], db);
  const taxes = await q<Tax>("SELECT * FROM taxes WHERE is_active", [], db);
  const overrides = await q<NightlyOverride>("SELECT night::text AS night, price_cents FROM nightly_prices WHERE vehicle_id = $1 AND night >= (now() AT TIME ZONE 'America/Los_Angeles')::date - 1", [vehicleId], db);
  return { rules, fees, extras, taxes, overrides };
}

/** All-in "from" price per vehicle (base rate × minimum stay + mandatory fees + tax). See allInPrice. */
export async function allInPrices(vehicles: Vehicle[], db: Db = pool): Promise<Map<string, AllInPrice | null>> {
  const fees = await q<Fee>("SELECT *, starts_on::text AS starts_on, ends_on::text AS ends_on FROM fees WHERE is_active AND starts_on IS NULL AND ends_on IS NULL ORDER BY sort_order", [], db);
  const taxes = await q<Tax>("SELECT * FROM taxes WHERE is_active", [], db);
  return new Map(vehicles.map((v) => [v.id, allInPrice(v, fees.filter((f) => !f.vehicle_id || f.vehicle_id === v.id), taxes)]));
}

export async function isReturningCustomer(userId: string | null | undefined, db: Db = pool) {
  if (!userId) return false;
  const r = await one<{ n: number }>("SELECT count(*)::int AS n FROM bookings WHERE customer_id = $1 AND status IN ('completed')", [userId], db);
  return (r?.n ?? 0) > 0;
}

export async function buildQuote(vehicle: Vehicle, input: Omit<QuoteInput, "today" | "returningCustomer">, userId?: string | null, db: Db = pool): Promise<Quote> {
  const settings = await getSettings(db);
  const data = await loadPricingData(vehicle.id, db);
  const promo = input.promoCode ? await one<Promo>("SELECT * FROM promo_codes WHERE upper(code) = upper($1)", [input.promoCode.trim()], db) : null;
  const returningCustomer = await isReturningCustomer(userId, db);
  return calculateQuote(vehicle, { ...data, promo }, settings.pricing, { ...input, today: todayLA(), returningCustomer });
}

// ---------------- Availability ----------------
export type DayState = "available" | "pending" | "confirmed" | "blocked" | "maintenance" | "external" | "past";
export type OccupancyRow = { id: string; vehicle_id: string; start: string; end: string; kind: string; booking_id: string | null; label: string | null; expires_at: string | null };

export async function releaseExpiredHolds(db: Db = pool) {
  await q("UPDATE occupancy SET active = false WHERE active AND kind = 'hold' AND expires_at < now()", [], db);
}

export async function occupancyBetween(vehicleId: string | null, from: string, to: string, db: Db = pool): Promise<OccupancyRow[]> {
  return q<OccupancyRow>(
    `SELECT id, vehicle_id, lower(period)::text AS start, upper(period)::text AS "end", kind, booking_id, label, expires_at
       FROM occupancy
      WHERE active AND (kind <> 'hold' OR expires_at > now())
        AND ($1::uuid IS NULL OR vehicle_id = $1) AND period && daterange($2::date, $3::date, '[)')
      ORDER BY lower(period)`,
    [vehicleId, from, to],
    db,
  );
}

/** Public availability: only "available" or "unavailable" per night — no details leak. Always computed live. */
export async function publicAvailability(vehicleId: string, from: string, to: string) {
  const rows = await occupancyBetween(vehicleId, from, to);
  const today = todayLA();
  const unavailable: string[] = [];
  for (let d = from; d < to; d = addDays(d, 1)) {
    if (d < today || rows.some((r) => d >= r.start && d < r.end)) unavailable.push(d);
  }
  return { from, to, unavailable, generatedAt: new Date().toISOString() };
}

function makeRef() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = randomBytes(6);
  return "FOW-" + Array.from(b, (x) => alphabet[x % alphabet.length]).join("");
}

async function logEvent(c: Db, bookingId: string, type: string, message: string | null, actorId: string | null) {
  await q("INSERT INTO booking_events(booking_id, type, message, actor_id) VALUES ($1,$2,$3,$4)", [bookingId, type, message, actorId], c);
}

// ---------------- Launch interlock ----------------
/**
 * What still blocks real reservations. On the LIVE site, booking requests are refused until the owner has
 * confirmed pricing, approved the policies and an agreement template, and verified the RV's details.
 * In preview mode the list is informational only (test bookings stay possible).
 */
export async function bookingBlockers(vehicle: Pick<Vehicle, "data_verified">, db: Db = pool): Promise<string[]> {
  const s = await getSettings(db);
  const out: string[] = [];
  if (!s.booking.directBookingEnabled) out.push("online booking turned off by the owner");
  if (!s.site.pricingConfirmed) out.push("pricing not confirmed");
  if (!s.booking.policiesApproved) out.push("policies not approved");
  if (!vehicle.data_verified) out.push("RV details not verified");
  const t = await one<{ n: number }>("SELECT count(*)::int n FROM agreement_templates WHERE status='approved'", [], db);
  if (!t?.n) out.push("no approved rental agreement");
  const legal = await q<{ key: string }>("SELECT key FROM content_blocks WHERE key IN ('page.policies.approved','page.terms.approved','page.privacy.approved') AND value='yes'", [], db);
  for (const [k, label] of [["page.policies.approved", "rental policies page not approved"], ["page.terms.approved", "terms page not approved"], ["page.privacy.approved", "privacy policy not approved"]] as const)
    if (!legal.some((r) => r.key === k)) out.push(label);
  return out;
}
export async function liveBookingBlockers(vehicle: Pick<Vehicle, "data_verified">, db: Db = pool): Promise<string[]> {
  return process.env.SITE_MODE === "live" ? bookingBlockers(vehicle, db) : [];
}

// ---------------- Requests ----------------
export type RequestInput = {
  vehicleId: string;
  customerId: string;
  start: string;
  end: string;
  guests?: number;
  pets?: boolean;
  /** How many pets (pet fees are per pet). Defaults to 1 when pets is true. */
  petCount?: number;
  delivery?: boolean;
  deliveryAddress?: string;
  deliveryMiles?: number;
  extras?: { id: string; qty: number }[];
  promoCode?: string | null;
  message?: string;
  /** Total the guest was shown. If prices changed since, the request is refused so they can review the new quote. */
  expectedTotalCents?: number;
};

export async function createBookingRequest(input: RequestInput): Promise<Booking> {
  const settings = await getSettings();
  try {
    return await tx(async (c) => {
      const vehicle = await getVehicle(input.vehicleId, c);
      if (!vehicle || !vehicle.is_active) throw new BookingError("This RV is not currently available for booking.");
      if ((await liveBookingBlockers(vehicle, c)).length) throw new BookingError("Online booking for this RV opens soon. Please contact us about your dates.");
      const quote = await buildQuote(vehicle, {
        start: input.start, end: input.end, pets: input.pets, petCount: input.petCount, delivery: input.delivery, deliveryMiles: input.deliveryMiles,
        extras: input.extras, promoCode: input.promoCode,
      }, input.customerId, c);
      const petCount = Math.max(0, Math.min(10, Math.floor(input.petCount ?? (input.pets ? 1 : 0))));
      if (!quote.ok) throw new BookingError(quote.errors.join(" "));
      if (input.expectedTotalCents != null && input.expectedTotalCents !== quote.totalCents)
        throw new BookingError(`The price for these dates changed while you were viewing them. The new total is $${(quote.totalCents / 100).toFixed(2)}. Please review the updated quote and send your request again.`);
      if (input.promoCode && quote.promoError) throw new BookingError(quote.promoError);
      if (petCount > 0 && vehicle.rules?.petsAllowed === false) throw new BookingError("Pets are not permitted in this RV.");

      await releaseExpiredHolds(c);
      const holdExpires = new Date(Date.now() + settings.booking.holdHours * 3600_000);
      const status: BookingStatus = settings.booking.autoConfirm ? "approved" : "requested";
      const paymentDue = settings.booking.autoConfirm ? new Date(Date.now() + settings.booking.paymentWindowHours * 3600_000) : null;
      const b = await one<Booking>(
        `INSERT INTO bookings (ref, vehicle_id, customer_id, source, status, start_date, end_date, guests, pets, delivery_requested,
            delivery_address, delivery_miles, customer_message, quote, total_cents, deposit_cents, reservation_payment_cents,
            balance_due_date, promo_code_id, hold_expires_at, payment_due_at, approved_at, pet_count, pickup_time, return_time)
         VALUES ($1,$2,$3,'direct',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20, CASE WHEN $4 = 'approved' THEN now() END, $21, $22, $23)
         RETURNING *`,
        [makeRef(), vehicle.id, input.customerId, status, input.start, input.end, input.guests ?? null, petCount > 0, !!input.delivery,
          input.deliveryAddress ?? null, input.deliveryMiles ?? null, input.message?.slice(0, 2000) ?? null,
          JSON.stringify({ ...quote, selection: { extras: input.extras ?? [], petCount, delivery: !!input.delivery, deliveryMiles: input.deliveryMiles ?? null } }),
          quote.totalCents, quote.depositCents, quote.reservationPaymentCents, quote.balanceDueDate, quote.promo?.id ?? null,
          paymentDue ?? holdExpires, paymentDue, petCount,
          // This RV's own pickup/return times, else the general ones from Settings
          (vehicle.rules?.pickupTime as string) || settings.booking.pickupWindow || null, (vehicle.rules?.returnTime as string) || settings.booking.returnWindow || null],
        c,
      );
      if (!b) throw new Error("insert failed");
      await q(
        `INSERT INTO occupancy (vehicle_id, period, kind, booking_id, expires_at, label)
         VALUES ($1, daterange($2::date, $3::date, '[)'), 'hold', $4, $5, $6)`,
        [vehicle.id, input.start, addDays(input.end, vehicle.turnaround_days), b.id, paymentDue ?? holdExpires, `Request ${b.ref}`],
        c,
      );
      if (quote.promo) await q("UPDATE promo_codes SET redemptions = redemptions + 1 WHERE id = $1", [quote.promo.id], c);
      await logEvent(c, b.id, "requested", null, input.customerId);
      return b;
    });
  } catch (e) {
    if (isExclusionViolation(e)) throw new BookingError("Sorry — those dates were just reserved or are no longer available. Please choose different dates.");
    throw e;
  }
}

async function lockBooking(c: PoolClient, id: string) {
  const b = await one<Booking>("SELECT * FROM bookings WHERE id = $1 FOR UPDATE", [id], c);
  if (!b) throw new BookingError("Booking not found");
  return b;
}

/** Ensure the booking has an active occupancy of the given kind; throws BookingError on conflict. */
async function setOccupancy(c: PoolClient, b: Booking, kind: "hold" | "confirmed", expiresAt: Date | null) {
  const v = await getVehicle(b.vehicle_id, c);
  const end = addDays(b.end_date, v?.turnaround_days ?? 0);
  await q("SAVEPOINT occ", [], c);
  try {
    await q("UPDATE occupancy SET active = false WHERE booking_id = $1 AND active", [b.id], c);
    await releaseExpiredHolds(c);
    await q(
      `INSERT INTO occupancy (vehicle_id, period, kind, booking_id, expires_at, label) VALUES ($1, daterange($2::date,$3::date,'[)'), $4, $5, $6, $7)`,
      [b.vehicle_id, b.start_date, end, kind, b.id, kind === "hold" ? expiresAt : null, `${kind === "hold" ? "Pending" : "Booking"} ${b.ref}`],
      c,
    );
    await q("RELEASE SAVEPOINT occ", [], c);
  } catch (e) {
    await q("ROLLBACK TO SAVEPOINT occ", [], c);
    if (isExclusionViolation(e)) throw new BookingError("These dates now overlap another reservation or block.");
    throw e;
  }
}

export async function approveBooking(id: string, adminId: string) {
  const settings = await getSettings();
  return tx(async (c) => {
    const b = await lockBooking(c, id);
    if (b.status !== "requested") throw new BookingError(`Cannot approve a booking that is ${b.status}.`);
    const due = new Date(Date.now() + settings.booking.paymentWindowHours * 3600_000);
    await setOccupancy(c, b, "hold", due);
    const out = await one<Booking>("UPDATE bookings SET status='approved', approved_at=now(), payment_due_at=$2, hold_expires_at=$2, updated_at=now() WHERE id=$1 RETURNING *", [id, due], c);
    await logEvent(c, id, "approved", null, adminId);
    await audit(adminId, "booking.approve", "booking", id, null, null, c);
    return out!;
  });
}

export async function declineBooking(id: string, adminId: string, reason: string) {
  return tx(async (c) => {
    const b = await lockBooking(c, id);
    if (!["requested", "approved"].includes(b.status)) throw new BookingError(`Cannot decline a booking that is ${b.status}.`);
    await q("UPDATE occupancy SET active=false WHERE booking_id=$1", [id], c);
    if (b.quote?.promo) await q("UPDATE promo_codes SET redemptions = greatest(0, redemptions - 1) WHERE id = $1", [b.quote.promo.id], c);
    const out = await one<Booking>("UPDATE bookings SET status='declined', cancellation_reason=$2, updated_at=now() WHERE id=$1 RETURNING *", [id, reason || null], c);
    await logEvent(c, id, "declined", reason || null, adminId);
    await audit(adminId, "booking.decline", "booking", id, { reason }, null, c);
    return out!;
  });
}

/** Called when the reservation (or full) payment succeeds. Idempotent. */
export async function confirmBooking(id: string, c: PoolClient): Promise<{ confirmed: boolean; conflict: boolean }> {
  const b = await lockBooking(c, id);
  if (["confirmed", "in_progress", "completed"].includes(b.status)) return { confirmed: true, conflict: false };
  if (!["approved", "requested", "expired"].includes(b.status)) return { confirmed: false, conflict: false };
  try {
    await setOccupancy(c, b, "confirmed", null);
  } catch (e) {
    if (e instanceof BookingError) {
      await logEvent(c, id, "conflict", "Payment received but dates are no longer available — refund required.", null);
      return { confirmed: false, conflict: true };
    }
    throw e;
  }
  await q("UPDATE bookings SET status='confirmed', confirmed_at=now(), hold_expires_at=NULL, payment_due_at=NULL, updated_at=now() WHERE id=$1", [id], c);
  await logEvent(c, id, "confirmed", null, null);
  return { confirmed: true, conflict: false };
}

export async function cancelBooking(id: string, actorId: string, reason: string, byCustomer: boolean) {
  return tx(async (c) => {
    const b = await lockBooking(c, id);
    if (!["requested", "approved", "confirmed"].includes(b.status)) throw new BookingError(`Cannot cancel a booking that is ${b.status}.`);
    if (byCustomer && b.customer_id !== actorId) throw new BookingError("Not allowed.");
    await q("UPDATE occupancy SET active=false WHERE booking_id=$1", [id], c);
    const out = await one<Booking>("UPDATE bookings SET status='cancelled', cancelled_at=now(), cancellation_reason=$2, updated_at=now() WHERE id=$1 RETURNING *", [id, reason || null], c);
    await logEvent(c, id, "cancelled", `${byCustomer ? "Customer" : "Owner"}: ${reason || "no reason given"}`, actorId);
    await audit(actorId, "booking.cancel", "booking", id, { reason, byCustomer }, null, c);
    return out!;
  });
}

export async function setBookingStatus(id: string, adminId: string, status: "in_progress" | "completed") {
  return tx(async (c) => {
    const b = await lockBooking(c, id);
    const allowed = status === "in_progress" ? ["confirmed"] : ["confirmed", "in_progress"];
    if (!allowed.includes(b.status)) throw new BookingError(`Cannot mark a ${b.status} booking as ${status}.`);
    await q("UPDATE bookings SET status=$2, updated_at=now() WHERE id=$1", [id, status], c);
    await logEvent(c, id, status, null, adminId);
    await audit(adminId, `booking.${status}`, "booking", id, null, null, c);
  });
}

/** Owner changes dates of an existing booking (validated against the exclusion constraint). */
/** A charge, add-on or credit the owner added to a booking after it was requested. Kept through repricing. */
export type AddedLine = QuoteLine & { id: string; added: true; addedAt: string };
type StoredQuote = Quote & { manual?: boolean; selection?: { extras: { id: string; qty: number }[]; petCount: number; delivery: boolean; deliveryMiles: number | null } };
const OPEN_FOR_CHANGES = ["requested", "approved", "confirmed", "active"];
const sumLines = (lines: { amountCents: number }[]) => lines.reduce((t, l) => t + l.amountCents, 0);

/** New total for a changed booking: the reservation payment is re-split only while it hasn't been paid yet. */
async function saveQuote(c: PoolClient, b: Booking, quote: StoredQuote, extra: { start?: string; end?: string; petCount?: number; guests?: number | null } = {}) {
  const total = Math.max(0, sumLines(quote.lines));
  quote.totalCents = total;
  const settings = await getSettings(c);
  const reservation = ["requested", "approved"].includes(b.status) && !quote.manual
    ? Math.min(total, Math.round((total * settings.pricing.reservationPaymentBps) / 10000)) : Math.min(b.reservation_payment_cents, total);
  quote.reservationPaymentCents = reservation;
  quote.balanceCents = total - reservation;
  await q(`UPDATE bookings SET quote=$2, total_cents=$3, reservation_payment_cents=$4, start_date=coalesce($5,start_date), end_date=coalesce($6,end_date),
             pet_count=coalesce($7,pet_count), pets=coalesce($7,pet_count) > 0, guests=coalesce($8,guests), updated_at=now() WHERE id=$1`,
    [b.id, JSON.stringify(quote), total, reservation, extra.start ?? null, extra.end ?? null, extra.petCount ?? null, extra.guests ?? null], c);
  return total;
}

/** Owner adds a charge, add-on or credit (negative) to an open booking. The balance due at pickup changes with it. */
export async function addBookingCharge(id: string, adminId: string, line: { label: string; detail?: string; amountCents: number; kind: "extra" | "fee" | "discount" }) {
  return tx(async (c) => {
    const b = await lockBooking(c, id);
    if (!OPEN_FOR_CHANGES.includes(b.status)) throw new BookingError("Charges can only be added to open bookings. After the trip, use Payments → charge the guest.");
    if (!line.label.trim() || !Number.isInteger(line.amountCents) || line.amountCents === 0) throw new BookingError("Enter a name and an amount.");
    const quote = b.quote as StoredQuote;
    const added: AddedLine = { id: randomUUID(), added: true, addedAt: new Date().toISOString(), code: "added", kind: line.kind, label: line.label.trim().slice(0, 120), detail: line.detail?.slice(0, 200) || undefined, amountCents: line.amountCents, taxable: false };
    quote.lines = [...quote.lines, added];
    if (sumLines(quote.lines) < 0) throw new BookingError("A credit can't make the total negative.");
    const before = b.total_cents;
    const total = await saveQuote(c, b, quote);
    await logEvent(c, id, "modified", `${line.amountCents < 0 ? "Credit" : "Charge"} added: ${added.label} ${(line.amountCents / 100).toFixed(2)} (total ${(before / 100).toFixed(2)} → ${(total / 100).toFixed(2)})`, adminId);
    await audit(adminId, "booking.charge_add", "booking", id, { line: added, before, total }, null, c);
    return { before, total, line: added };
  });
}

export async function removeBookingCharge(id: string, adminId: string, lineId: string) {
  return tx(async (c) => {
    const b = await lockBooking(c, id);
    if (!OPEN_FOR_CHANGES.includes(b.status)) throw new BookingError("Only open bookings can be changed.");
    const quote = b.quote as StoredQuote;
    const line = quote.lines.find((l) => (l as AddedLine).added && (l as AddedLine).id === lineId);
    if (!line) throw new BookingError("That charge was not found (only charges you added can be removed).");
    quote.lines = quote.lines.filter((l) => l !== line);
    if (sumLines(quote.lines) < 0) throw new BookingError("Removing this would make the total negative.");
    const before = b.total_cents;
    const total = await saveQuote(c, b, quote);
    await logEvent(c, id, "modified", `Removed: ${line.label} (total ${(before / 100).toFixed(2)} → ${(total / 100).toFixed(2)})`, adminId);
    await audit(adminId, "booking.charge_remove", "booking", id, { line, before, total }, null, c);
    return { before, total, line };
  });
}

/**
 * Owner changes an open booking: dates, number of pets, travelers. With reprice=true the rental, fees and the guest's
 * add-ons are recalculated at today's rates (owner-added charges are kept); otherwise the existing lines are kept.
 * newTotalCents, if given, wins: the difference is shown as an "Owner adjustment" line so the itemization always adds up.
 */
export async function modifyBooking(id: string, adminId: string, input: { start: string; end: string; petCount?: number; guests?: number | null; reprice: boolean; newTotalCents?: number }) {
  return tx(async (c) => {
    const b = await lockBooking(c, id);
    if (!OPEN_FOR_CHANGES.includes(b.status)) throw new BookingError("Only open bookings can be modified.");
    if (input.end <= input.start) throw new BookingError("Return must be after pickup.");
    const old = b.quote as StoredQuote;
    const petCount = input.petCount ?? b.pet_count ?? 0;
    const added = old.lines.filter((l) => (l as AddedLine).added && l.label !== "Owner adjustment");
    let quote: StoredQuote;
    const datesChanged = input.start !== b.start_date || input.end !== b.end_date;
    if (input.reprice && !old.manual) {
      const vehicle = (await getVehicle(b.vehicle_id, c))!;
      const data = await loadPricingData(vehicle.id, c);
      const extrasSel = old.selection?.extras ?? old.lines.filter((l) => l.code.startsWith("extra:")).map((l) => {
        const x = data.extras.find((e) => `extra:${e.id}` === l.code);
        const unit = x ? (x.calc === "per_night" ? x.amount_cents * (old.nights || 1) : x.amount_cents) : 0;
        return { id: l.code.slice(6), qty: unit > 0 ? Math.max(1, Math.round(l.amountCents / unit)) : 1 };
      });
      const settings = await getSettings(c);
      const fresh = calculateQuote(vehicle, data, settings.pricing, {
        start: input.start, end: input.end, petCount, pets: petCount > 0, extras: extrasSel,
        delivery: old.selection?.delivery ?? b.delivery_requested, deliveryMiles: old.selection?.deliveryMiles ?? undefined, today: input.start, // owner's change: no lead-time rules
      });
      if (vehicle.base_nightly_cents <= 0) throw new BookingError("This RV has no nightly rate set, so it can't be repriced. Enter a new total instead.");
      quote = { ...fresh, selection: { extras: extrasSel, petCount, delivery: old.selection?.delivery ?? b.delivery_requested, deliveryMiles: old.selection?.deliveryMiles ?? null }, lines: [...fresh.lines, ...added] };
    } else {
      // Keep every line; a previous owner adjustment is replaced only when a new total is entered.
      const keep = input.newTotalCents != null ? old.lines.filter((l) => !((l as AddedLine).added && l.label === "Owner adjustment")) : old.lines;
      quote = { ...old, start: input.start, end: input.end, nights: diffDays(input.start, input.end), lines: keep };
    }
    if (input.newTotalCents != null) {
      const diff = input.newTotalCents - sumLines(quote.lines);
      if (diff !== 0) quote.lines = [...quote.lines, { id: randomUUID(), added: true, addedAt: new Date().toISOString(), code: "added", kind: diff < 0 ? "discount" : "fee", label: "Owner adjustment", amountCents: diff, taxable: false } as AddedLine];
    }
    if (sumLines(quote.lines) < 0) throw new BookingError("The new total can't be negative.");
    if (datesChanged) {
      const kind = b.status === "requested" || b.status === "approved" ? "hold" : "confirmed";
      await setOccupancy(c, { ...b, start_date: input.start, end_date: input.end }, kind, kind === "hold" ? new Date(b.hold_expires_at ?? Date.now() + 86400_000) : null);
    }
    const before = b.total_cents;
    const total = await saveQuote(c, b, quote, { start: input.start, end: input.end, petCount, guests: input.guests ?? null });
    const what = [datesChanged && `dates ${b.start_date}→${input.start}, ${b.end_date}→${input.end}`, petCount !== (b.pet_count ?? 0) && `pets ${b.pet_count ?? 0}→${petCount}`,
      input.guests != null && input.guests !== b.guests && `travelers ${b.guests ?? "?"}→${input.guests}`, total !== before && `total ${(before / 100).toFixed(2)}→${(total / 100).toFixed(2)}`].filter(Boolean).join("; ");
    await logEvent(c, id, "modified", `Booking changed: ${what || "no changes"}`, adminId);
    await audit(adminId, "booking.modify", "booking", id, { from: [b.start_date, b.end_date, b.pet_count, b.guests, before], to: [input.start, input.end, petCount, input.guests, total], reprice: input.reprice }, null, c);
    return { before, total, summary: what };
  });
}

/** Kept for existing callers: change dates and optionally set a new total without repricing. */
export async function changeBookingDates(id: string, adminId: string, start: string, end: string, newTotalCents?: number) {
  return modifyBooking(id, adminId, { start, end, reprice: false, newTotalCents });
}

export type ManualBookingInput = {
  vehicleId: string; start: string; end: string; source: string; totalCents: number; customerName?: string;
  customerEmail?: string; customerPhone?: string; externalRef?: string; notes?: string; depositCents?: number;
};

/** Owner-entered reservation (phone, repeat guest or marketplace booking) — confirmed immediately. */
export async function createManualBooking(input: ManualBookingInput, adminId: string): Promise<Booking> {
  try {
    return await tx(async (c) => {
      const vehicle = await getVehicle(input.vehicleId, c);
      if (!vehicle) throw new BookingError("Vehicle not found");
      if (input.end <= input.start) throw new BookingError("Return must be after pickup.");
      let customerId: string | null = null;
      if (input.customerEmail) {
        const existing = await one<{ id: string }>("SELECT id FROM users WHERE lower(email)=lower($1)", [input.customerEmail], c);
        customerId = existing?.id ?? (await one<{ id: string }>(
          "INSERT INTO users(email, name, phone, role) VALUES ($1,$2,$3,'customer') RETURNING id",
          [input.customerEmail.toLowerCase(), input.customerName || input.customerEmail, input.customerPhone ?? null], c))!.id;
      }
      const quote = { manual: true, lines: [{ code: "manual", kind: "rental", label: `Manual booking (${input.source})`, amountCents: input.totalCents, taxable: false }], totalCents: input.totalCents, nights: 0 };
      const b = await one<Booking>(
        `INSERT INTO bookings (ref, vehicle_id, customer_id, source, status, start_date, end_date, quote, total_cents, deposit_cents,
           reservation_payment_cents, external_ref, internal_notes, confirmed_at)
         VALUES ($1,$2,$3,$4,'confirmed',$5,$6,$7,$8,$9,0,$10,$11, now()) RETURNING *`,
        [makeRef(), vehicle.id, customerId, input.source, input.start, input.end, JSON.stringify(quote), input.totalCents,
          input.depositCents ?? 0, input.externalRef ?? null, [input.customerName && !input.customerEmail ? `Guest: ${input.customerName}` : null, input.customerPhone ? `Phone: ${input.customerPhone}` : null, input.notes].filter(Boolean).join("\n") || null],
        c,
      );
      await releaseExpiredHolds(c);
      await q(
        `INSERT INTO occupancy (vehicle_id, period, kind, booking_id, label, created_by) VALUES ($1, daterange($2::date,$3::date,'[)'), 'confirmed', $4, $5, $6)`,
        [vehicle.id, input.start, addDays(input.end, vehicle.turnaround_days), b!.id, `${input.source} ${b!.ref}`, adminId], c,
      );
      await logEvent(c, b!.id, "manual_created", `Source: ${input.source}`, adminId);
      await audit(adminId, "booking.manual_create", "booking", b!.id, input, null, c);
      return b!;
    });
  } catch (e) {
    if (isExclusionViolation(e)) throw new BookingError("Those dates overlap an existing reservation, pending request or block.");
    throw e;
  }
}

export async function addBlock(vehicleId: string, start: string, end: string, kind: "blocked" | "maintenance" | "external", label: string, adminId: string) {
  if (end <= start) throw new BookingError("End date must be after start date.");
  try {
    await tx(async (c) => {
      await releaseExpiredHolds(c);
      const r = await one<{ id: string }>(
        `INSERT INTO occupancy (vehicle_id, period, kind, label, created_by) VALUES ($1, daterange($2::date,$3::date,'[)'), $4, $5, $6) RETURNING id`,
        [vehicleId, start, end, kind, label || null, adminId], c,
      );
      await audit(adminId, "calendar.block", "occupancy", r!.id, { vehicleId, start, end, kind, label }, null, c);
    });
  } catch (e) {
    if (isExclusionViolation(e)) throw new BookingError("Those dates overlap an existing reservation, pending request or block.");
    throw e;
  }
}

export async function removeBlock(id: string, adminId: string) {
  const r = await one<{ id: string }>("UPDATE occupancy SET active=false WHERE id=$1 AND booking_id IS NULL AND active RETURNING id", [id]);
  if (!r) throw new BookingError("Block not found (reservations must be cancelled from the booking page).");
  await audit(adminId, "calendar.unblock", "occupancy", id);
}

/** Housekeeping: expire unanswered requests and unpaid approvals. Returns affected bookings. */
export async function expireStaleBookings(): Promise<Booking[]> {
  return tx(async (c) => {
    const rows = await q<Booking>(
      `UPDATE bookings SET status='expired', updated_at=now()
        WHERE status IN ('requested','approved') AND hold_expires_at IS NOT NULL AND hold_expires_at < now()
        RETURNING *`, [], c);
    for (const b of rows) {
      await q("UPDATE occupancy SET active=false WHERE booking_id=$1", [b.id], c);
      await logEvent(c, b.id, "expired", b.status === "approved" ? "Payment window elapsed" : "Request not answered in time", null);
    }
    await releaseExpiredHolds(c);
    return rows;
  });
}

export async function paidCents(bookingId: string, db: Db = pool) {
  const r = await one<{ paid: number }>(
    `SELECT coalesce(sum(amount_cents - refunded_cents),0)::int AS paid FROM payments
      WHERE booking_id=$1 AND status IN ('succeeded','partially_refunded','refunded') AND purpose IN ('reservation','balance','full','manual')`,
    [bookingId], db);
  return r?.paid ?? 0;
}
