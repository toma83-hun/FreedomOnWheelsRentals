/**
 * Pure pricing engine. No I/O — callers pass in the vehicle, rules and settings.
 * Every number is integer cents (or basis points for percentages). Unit-tested in tests/unit/pricing.test.ts.
 */
import { addDays, dayOfWeek, diffDays, eachNight, isValidDate } from "./dates";

export type VehiclePricing = {
  id: string;
  base_nightly_cents: number;
  weekend_nightly_cents: number | null;
  min_nights: number;
  max_nights: number | null;
  included_miles_per_night: number | null;
  extra_mile_cents: number;
  generator_hours_per_night: number | null;
  extra_generator_hour_cents: number;
  security_deposit_cents: number;
};

export type RateRule = {
  id: string;
  vehicle_id: string | null;
  name: string;
  kind: "season" | "event" | "holiday";
  start_date: string;
  end_date: string; // inclusive night
  nightly_cents: number | null;
  weekend_nightly_cents: number | null;
  min_nights: number | null;
  priority: number;
  is_active: boolean;
};

export type Fee = {
  id: string;
  vehicle_id: string | null;
  code: string;
  name: string;
  calc: "flat" | "per_night" | "per_mile" | "percent";
  amount_cents: number;
  applies: "always" | "pets" | "delivery" | "optional";
  taxable: boolean;
  is_active: boolean;
  /** Optional date window (inclusive nights, YYYY-MM-DD): the fee applies only if a booked night falls inside it. */
  starts_on?: string | null;
  ends_on?: string | null;
};

export type Extra = {
  id: string;
  vehicle_id: string | null;
  name: string;
  calc: "flat" | "per_night" | "per_unit";
  amount_cents: number;
  max_qty: number;
  taxable: boolean;
  is_active: boolean;
};

export type Tax = { id: string; name: string; rate_bps: number; is_active: boolean };

export type Promo = {
  id: string;
  code: string;
  kind: "percent" | "fixed";
  amount: number;
  min_nights: number | null;
  valid_from: string | null;
  valid_to: string | null;
  max_redemptions: number | null;
  redemptions: number;
  vehicle_id: string | null;
  is_active: boolean;
};

export type PricingSettings = {
  reservationPaymentBps: number;        // share of total due to confirm (e.g. 3000 = 30%)
  balanceDueDaysBefore: number;         // remaining balance due N days before pickup
  returningCustomerBps: number;         // 0 = disabled
  lengthOfStayDiscounts: { minNights: number; bps: number }[];
  discountStacking: boolean;            // false = only the single largest discount applies
  minLeadDays: number;
  maxAdvanceDays: number;
  lastMinuteDays?: number;              // pickup within N days of today earns lastMinuteBps off; 0/undefined = off
  lastMinuteBps?: number;
};

/** Owner-set price for one night (Admin → Calendar). Beats every general rule for that night. */
export type NightlyOverride = { night: string; price_cents: number };

export type QuoteInput = {
  start: string;
  end: string;
  pets?: boolean;
  /** Number of pets; pet fees are charged per pet. Defaults to 1 when pets is true. */
  petCount?: number;
  delivery?: boolean;
  deliveryMiles?: number;
  extras?: { id: string; qty: number }[];
  promoCode?: string | null;
  returningCustomer?: boolean;
  today: string;
};

export type QuoteLine = {
  code: string;
  label: string;
  detail?: string;
  kind: "rental" | "fee" | "extra" | "discount" | "tax";
  amountCents: number; // discounts are negative
  taxable: boolean;
};

export type Quote = {
  ok: boolean;
  errors: string[];
  start: string;
  end: string;
  nights: number;
  minNights: number;
  nightly: { date: string; cents: number; rule: string | null; weekend: boolean; override?: boolean }[];
  lines: QuoteLine[];
  rentalCents: number;
  feesCents: number;
  extrasCents: number;
  discountCents: number; // positive number
  taxCents: number;
  totalCents: number;
  depositCents: number;
  reservationPaymentCents: number;
  balanceCents: number;
  balanceDueDate: string | null;
  payInFull: boolean;
  promo: { id: string; code: string } | null;
  promoError: string | null;
  mileage: { includedMiles: number | null; extraMileCents: number };
  generator: { includedHours: number | null; extraHourCents: number };
  currency: "usd";
};

const isWeekendNight = (d: string) => {
  const w = dayOfWeek(d);
  return w === 5 || w === 6; // Friday & Saturday nights
};

/** Highest priority applicable rule; vehicle-specific beats global on equal priority. */
export function ruleFor(date: string, vehicleId: string, rules: RateRule[]): RateRule | null {
  let best: RateRule | null = null;
  for (const r of rules) {
    if (!r.is_active) continue;
    if (r.vehicle_id && r.vehicle_id !== vehicleId) continue;
    if (date < r.start_date || date > r.end_date) continue;
    if (
      !best ||
      r.priority > best.priority ||
      (r.priority === best.priority && r.vehicle_id && !best.vehicle_id)
    ) best = r;
  }
  return best;
}

/**
 * Price of one night. Order of precedence: owner's per-night override, then the highest-priority seasonal/holiday/event
 * rule (its weekend price on Fri/Sat nights), then the RV's weekend rate, then the RV's base nightly rate.
 * `defaultCents` is what the night would cost without an override (shown in the calendar and used by "reset").
 */
export function priceNight(date: string, vehicle: Pick<VehiclePricing, "id" | "base_nightly_cents" | "weekend_nightly_cents">, rules: RateRule[], overrides?: Map<string, number>) {
  const rule = ruleFor(date, vehicle.id, rules);
  const weekendNight = isWeekendNight(date);
  let defaultCents: number, weekdayCents: number;
  if (rule) {
    const ruleBase = rule.nightly_cents ?? vehicle.base_nightly_cents;
    weekdayCents = ruleBase;
    defaultCents = weekendNight ? rule.weekend_nightly_cents ?? (rule.nightly_cents != null ? rule.nightly_cents : vehicle.weekend_nightly_cents ?? ruleBase) : ruleBase;
  } else {
    weekdayCents = vehicle.base_nightly_cents;
    defaultCents = weekendNight ? vehicle.weekend_nightly_cents ?? vehicle.base_nightly_cents : vehicle.base_nightly_cents;
  }
  const o = overrides?.get(date);
  const override = o != null;
  const cents = override ? o : defaultCents;
  return {
    date, cents, defaultCents, override, rule: override ? null : rule?.name ?? null, ruleMinNights: rule?.min_nights ?? null,
    // Only label a night as "weekend" when a distinct weekend price actually applies.
    weekend: !override && weekendNight && cents !== weekdayCents,
  };
}

export function validatePromo(p: Promo | null | undefined, vehicleId: string, start: string, nights: number): string | null {
  if (!p || !p.is_active) return "This promo code is not valid.";
  if (p.vehicle_id && p.vehicle_id !== vehicleId) return "This promo code does not apply to this RV.";
  if (p.valid_from && start < p.valid_from) return "This promo code is not valid for these dates.";
  if (p.valid_to && start > p.valid_to) return "This promo code has expired.";
  if (p.min_nights && nights < p.min_nights) return `This promo code requires at least ${p.min_nights} nights.`;
  if (p.max_redemptions != null && p.redemptions >= p.max_redemptions) return "This promo code has been fully redeemed.";
  return null;
}

export function calculateQuote(
  vehicle: VehiclePricing,
  data: { rules: RateRule[]; fees: Fee[]; extras: Extra[]; taxes: Tax[]; promo?: Promo | null; overrides?: NightlyOverride[] },
  settings: PricingSettings,
  input: QuoteInput,
): Quote {
  const errors: string[] = [];
  const empty: Quote = {
    ok: false, errors, start: input.start, end: input.end, nights: 0, minNights: vehicle.min_nights,
    nightly: [], lines: [], rentalCents: 0, feesCents: 0, extrasCents: 0, discountCents: 0, taxCents: 0,
    totalCents: 0, depositCents: vehicle.security_deposit_cents, reservationPaymentCents: 0, balanceCents: 0,
    balanceDueDate: null, payInFull: true, promo: null, promoError: null,
    mileage: { includedMiles: null, extraMileCents: vehicle.extra_mile_cents },
    generator: { includedHours: null, extraHourCents: vehicle.extra_generator_hour_cents }, currency: "usd",
  };
  if (!isValidDate(input.start) || !isValidDate(input.end)) {
    errors.push("Please choose valid pickup and return dates.");
    return empty;
  }
  const nights = diffDays(input.start, input.end);
  if (nights <= 0) {
    errors.push("Return date must be after pickup date.");
    return empty;
  }
  if (nights > 120) {
    errors.push("Please contact us for rentals longer than 120 nights.");
    return empty;
  }
  if (vehicle.base_nightly_cents <= 0) {
    errors.push("Pricing for this RV has not been configured yet. Please contact us for a quote.");
  }
  const lead = diffDays(input.today, input.start);
  if (lead < settings.minLeadDays) errors.push(`Pickup must be at least ${settings.minLeadDays} day(s) from today.`);
  if (lead > settings.maxAdvanceDays) errors.push(`Reservations open up to ${settings.maxAdvanceDays} days in advance.`);

  // Nightly rates
  let minNights = vehicle.min_nights;
  const overrides = new Map((data.overrides ?? []).map((o) => [o.night, o.price_cents]));
  const nightly = eachNight(input.start, input.end).map((date) => {
    const n = priceNight(date, vehicle, data.rules, overrides);
    if (n.ruleMinNights && n.ruleMinNights > minNights) minNights = n.ruleMinNights;
    return { date, cents: n.cents, rule: n.rule, weekend: n.weekend, override: n.override };
  });
  if (nights < minNights) errors.push(`These dates require a minimum of ${minNights} nights.`);
  if (vehicle.max_nights && nights > vehicle.max_nights) errors.push(`Maximum rental length is ${vehicle.max_nights} nights.`);

  const lines: QuoteLine[] = [];
  const rentalCents = nightly.reduce((s, n) => s + n.cents, 0);
  // Group consecutive identical rates for a readable breakdown
  const groups = new Map<string, { count: number; cents: number; label: string }>();
  for (const n of nightly) {
    const label = n.override ? "Special nightly rate" : n.rule ? `${n.rule}${n.weekend ? " (weekend)" : ""}` : n.weekend ? "Weekend nights" : "Nightly rate";
    const k = `${label}|${n.cents}`;
    const g = groups.get(k) ?? { count: 0, cents: n.cents, label };
    g.count++;
    groups.set(k, g);
  }
  for (const g of groups.values()) {
    lines.push({ code: "rental", kind: "rental", label: g.label, detail: `${g.count} × $${(g.cents / 100).toFixed(2)}`, amountCents: g.count * g.cents, taxable: true });
  }

  // Discounts (apply to rental nights only)
  const discounts: QuoteLine[] = [];
  const los = [...settings.lengthOfStayDiscounts].sort((a, b) => b.minNights - a.minNights).find((d) => nights >= d.minNights);
  if (los && los.bps > 0) discounts.push({ code: "los", kind: "discount", label: `${los.minNights}+ night discount`, detail: `${los.bps / 100}%`, amountCents: -Math.round((rentalCents * los.bps) / 10000), taxable: true });
  // Last-minute discount: only on nights that still use the general rates (a per-night price the owner set is final).
  const lmBase = nightly.filter((n) => !n.override).reduce((s, n) => s + n.cents, 0);
  if (settings.lastMinuteDays && settings.lastMinuteBps && settings.lastMinuteBps > 0 && lead >= 0 && lead <= settings.lastMinuteDays && lmBase > 0)
    discounts.push({ code: "last_minute", kind: "discount", label: "Last-minute discount", detail: `${settings.lastMinuteBps / 100}%`, amountCents: -Math.round((lmBase * settings.lastMinuteBps) / 10000), taxable: true });
  if (input.returningCustomer && settings.returningCustomerBps > 0) discounts.push({ code: "returning", kind: "discount", label: "Returning guest discount", detail: `${settings.returningCustomerBps / 100}%`, amountCents: -Math.round((rentalCents * settings.returningCustomerBps) / 10000), taxable: true });
  let promo: Quote["promo"] = null;
  let promoError: string | null = null;
  if (input.promoCode) {
    promoError = validatePromo(data.promo, vehicle.id, input.start, nights);
    if (!promoError && data.promo) {
      const p = data.promo;
      const amt = p.kind === "percent" ? Math.round((rentalCents * p.amount) / 10000) : p.amount;
      discounts.push({ code: "promo", kind: "discount", label: `Promo ${p.code.toUpperCase()}`, detail: p.kind === "percent" ? `${p.amount / 100}%` : undefined, amountCents: -amt, taxable: true });
      promo = { id: p.id, code: p.code };
    }
  }
  let applied = discounts;
  if (!settings.discountStacking && discounts.length > 1) {
    applied = [discounts.reduce((a, b) => (a.amountCents < b.amountCents ? a : b))];
    if (promo && applied[0].code !== "promo") { promoError = "A larger discount is already applied; promo codes cannot be combined."; promo = null; }
  }
  let discountCents = -applied.reduce((s, d) => s + d.amountCents, 0);
  if (discountCents > rentalCents) {
    discountCents = rentalCents;
    applied = [{ code: "discount", kind: "discount", label: "Discounts", amountCents: -rentalCents, taxable: true }];
  }
  lines.push(...applied);
  const rentalAfterDiscount = rentalCents - discountCents;

  // Fees
  let feesCents = 0;
  const petCount = Math.max(0, Math.min(10, Math.floor(input.petCount ?? (input.pets ? 1 : 0))));
  for (const f of data.fees) {
    if (!f.is_active || (f.vehicle_id && f.vehicle_id !== vehicle.id) || f.applies === "optional") continue;
    if (f.applies === "pets" && petCount < 1) continue;
    if ((f.starts_on || f.ends_on) && !nightly.some((n) => (!f.starts_on || n.date >= f.starts_on) && (!f.ends_on || n.date <= f.ends_on))) continue;
    const per = f.applies === "pets" ? petCount : 1; // pet fees are charged per pet
    const perTxt = per > 1 ? `${per} pets × ` : "";
    if (f.applies === "delivery" && !input.delivery) continue;
    let amt = 0;
    let detail: string | undefined;
    if (f.calc === "flat") { amt = f.amount_cents * per; if (per > 1) detail = `${perTxt}$${(f.amount_cents / 100).toFixed(2)}`; }
    else if (f.calc === "per_night") { amt = f.amount_cents * nights * per; detail = `${perTxt}${nights} nights × $${(f.amount_cents / 100).toFixed(2)}`; }
    else if (f.calc === "per_mile") { const m = Math.max(0, Math.round(input.deliveryMiles ?? 0)); amt = f.amount_cents * m; detail = `${m} mi × $${(f.amount_cents / 100).toFixed(2)}`; }
    else if (f.calc === "percent") { amt = Math.round((rentalAfterDiscount * f.amount_cents) / 10000); detail = `${f.amount_cents / 100}%`; }
    if (amt <= 0) continue;
    feesCents += amt;
    lines.push({ code: `fee:${f.code}`, kind: "fee", label: f.name, detail, amountCents: amt, taxable: f.taxable });
  }

  // Extras
  let extrasCents = 0;
  for (const sel of input.extras ?? []) {
    const x = data.extras.find((e) => e.id === sel.id && e.is_active && (!e.vehicle_id || e.vehicle_id === vehicle.id));
    if (!x) continue;
    const qty = Math.min(Math.max(1, Math.floor(sel.qty || 1)), x.max_qty);
    let amt = 0;
    let detail: string | undefined;
    if (x.calc === "flat") { amt = x.amount_cents * qty; if (qty > 1) detail = `${qty} × $${(x.amount_cents / 100).toFixed(2)}`; }
    else if (x.calc === "per_night") { amt = x.amount_cents * nights * qty; detail = `${nights} nights${qty > 1 ? ` × ${qty}` : ""}`; }
    else { amt = x.amount_cents * qty; detail = `${qty} × $${(x.amount_cents / 100).toFixed(2)}`; }
    extrasCents += amt;
    lines.push({ code: `extra:${x.id}`, kind: "extra", label: x.name, detail, amountCents: amt, taxable: x.taxable });
  }

  // Taxes
  const taxableBase = lines.filter((l) => l.taxable && l.kind !== "tax").reduce((s, l) => s + l.amountCents, 0);
  let taxCents = 0;
  for (const t of data.taxes) {
    if (!t.is_active || t.rate_bps <= 0) continue;
    const amt = Math.round((taxableBase * t.rate_bps) / 10000);
    taxCents += amt;
    lines.push({ code: `tax:${t.id}`, kind: "tax", label: t.name, detail: `${t.rate_bps / 100}%`, amountCents: amt, taxable: false });
  }

  const totalCents = rentalAfterDiscount + feesCents + extrasCents + taxCents;
  const balanceDueDate = addDays(input.start, -settings.balanceDueDaysBefore);
  const payInFull = balanceDueDate <= input.today || settings.reservationPaymentBps >= 10000;
  const reservationPaymentCents = payInFull ? totalCents : Math.round((totalCents * settings.reservationPaymentBps) / 10000);

  return {
    ok: errors.length === 0,
    errors,
    start: input.start,
    end: input.end,
    nights,
    minNights,
    nightly,
    lines,
    rentalCents,
    feesCents,
    extrasCents,
    discountCents,
    taxCents,
    totalCents,
    depositCents: vehicle.security_deposit_cents,
    reservationPaymentCents,
    balanceCents: totalCents - reservationPaymentCents,
    balanceDueDate: payInFull ? null : balanceDueDate,
    payInFull,
    promo,
    promoError,
    mileage: { includedMiles: vehicle.included_miles_per_night == null ? null : vehicle.included_miles_per_night * nights, extraMileCents: vehicle.extra_mile_cents },
    generator: { includedHours: vehicle.generator_hours_per_night == null ? null : vehicle.generator_hours_per_night * nights, extraHourCents: vehicle.extra_generator_hour_cents },
    currency: "usd",
  };
}

/** Refund owed under tiered cancellation policy. tiers sorted by daysBefore desc; first tier where daysUntilPickup >= daysBefore applies. */
export function cancellationRefund(paidCents: number, daysUntilPickup: number, tiers: { daysBefore: number; refundBps: number }[]): { refundCents: number; tier: { daysBefore: number; refundBps: number } | null } {
  const sorted = [...tiers].sort((a, b) => b.daysBefore - a.daysBefore);
  const tier = sorted.find((t) => daysUntilPickup >= t.daysBefore) ?? null;
  const bps = tier?.refundBps ?? 0;
  return { refundCents: Math.round((paidCents * bps) / 10000), tier };
}

/**
 * Plain-English lines for the cancellation tiers. Uses the SAME tier semantics as cancellationRefund():
 * a tier applies when daysUntilPickup >= daysBefore; the highest qualifying tier wins.
 */
export function describeCancellationTiers(tiers: { daysBefore: number; refundBps: number }[]): string[] {
  const sorted = [...tiers].sort((a, b) => b.daysBefore - a.daysBefore);
  const pct = (bps: number) => (bps >= 10000 ? "a full refund" : bps <= 0 ? "no refund" : `a ${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}% refund`);
  const out: string[] = [];
  sorted.forEach((t, i) => {
    const upper = i === 0 ? null : sorted[i - 1].daysBefore - 1;
    const when = t.daysBefore === 0
      ? (upper == null ? "Any time before pickup" : upper === 0 ? "On the day of pickup" : `Less than ${upper + 1} days before pickup`)
      : upper == null ? `${t.daysBefore} or more days before pickup` : upper === t.daysBefore ? `${t.daysBefore} days before pickup` : `${t.daysBefore}–${upper} days before pickup`;
    out.push(`${when}: ${pct(t.refundBps)} of rental payments`);
  });
  const lowest = sorted[sorted.length - 1];
  if (lowest && lowest.daysBefore > 0) out.push(`Less than ${lowest.daysBefore} days before pickup: no refund of rental payments`);
  return out;
}

/** Customer-facing wording for the refundable security deposit, consistent with the amount stored on the booking. */
export function depositLabel(depositCents: number, pricingConfirmed: boolean, fmt: (c: number) => string): string {
  if (depositCents > 0) return fmt(depositCents);
  return pricingConfirmed ? "None" : "$0 (not yet set by the owner)";
}

export type AllInPrice = { nights: number; totalCents: number; perNightCents: number };

/**
 * Advertised "all-in" price (California SB 478): the base nightly rate for the minimum stay plus every mandatory fee
 * (fees that always apply, e.g. preparation and insurance) and tax. Optional extras, pet and delivery fees, mileage
 * overage and the refundable security deposit are excluded because they depend on the guest's choices.
 * Uses the general weekday rate with no discounts, so it never understates what a guest pays for that stay.
 */
export function allInPrice(vehicle: VehiclePricing, fees: Fee[], taxes: Tax[]): AllInPrice | null {
  if (vehicle.base_nightly_cents <= 0) return null;
  const nights = Math.max(1, vehicle.min_nights || 1);
  const start = "2030-01-07"; // a Monday: weekday nights at the general rate
  const settings: PricingSettings = { reservationPaymentBps: 10000, balanceDueDaysBefore: 0, returningCustomerBps: 0, lengthOfStayDiscounts: [], discountStacking: false, minLeadDays: 0, maxAdvanceDays: 100000 };
  const q = calculateQuote({ ...vehicle, weekend_nightly_cents: null, max_nights: null }, { rules: [], fees, extras: [], taxes }, settings, { start, end: addDays(start, nights), today: start });
  return { nights, totalCents: q.totalCents, perNightCents: Math.round(q.totalCents / nights) };
}
