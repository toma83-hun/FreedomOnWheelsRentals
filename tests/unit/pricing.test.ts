import { describe, expect, it } from "vitest";
import { allInPrice, calculateQuote, type Fee, cancellationRefund, ruleFor, validatePromo, type PricingSettings, type RateRule, type VehiclePricing, type Promo } from "@/lib/pricing";

const V: VehiclePricing = {
  id: "v1", base_nightly_cents: 20000, weekend_nightly_cents: 25000, min_nights: 2, max_nights: null,
  included_miles_per_night: 100, extra_mile_cents: 45, generator_hours_per_night: null, extra_generator_hour_cents: 0, security_deposit_cents: 100000,
};
const S: PricingSettings = { reservationPaymentBps: 3000, balanceDueDaysBefore: 14, returningCustomerBps: 0, lengthOfStayDiscounts: [], discountStacking: false, minLeadDays: 1, maxAdvanceDays: 540 };
const empty = { rules: [], fees: [], extras: [], taxes: [] };
const today = "2027-01-01";
// 2027-03-10 is a Wednesday. Nights: Wed, Thu, Fri, Sat → 2 weekday + 2 weekend.
const base = { start: "2027-03-10", end: "2027-03-14", today };

describe("calculateQuote", () => {
  it("prices weekday and weekend nights separately", () => {
    const q = calculateQuote(V, empty, S, base);
    expect(q.ok).toBe(true);
    expect(q.nights).toBe(4);
    expect(q.rentalCents).toBe(2 * 20000 + 2 * 25000);
    expect(q.totalCents).toBe(90000);
    expect(q.mileage.includedMiles).toBe(400);
  });

  it("does not label nights as weekend when no weekend price exists", () => {
    const q = calculateQuote({ ...V, weekend_nightly_cents: null }, empty, S, base);
    expect(q.lines.filter((l) => l.kind === "rental")).toHaveLength(1);
    expect(q.lines[0].label).toBe("Nightly rate");
  });

  it("splits reservation payment and balance with a due date", () => {
    const q = calculateQuote(V, empty, S, base);
    expect(q.reservationPaymentCents).toBe(27000);
    expect(q.balanceCents).toBe(63000);
    expect(q.balanceDueDate).toBe("2027-02-24");
    expect(q.reservationPaymentCents + q.balanceCents).toBe(q.totalCents);
  });

  it("requires payment in full when the balance due date has passed", () => {
    const q = calculateQuote(V, empty, S, { ...base, today: "2027-03-01" });
    expect(q.payInFull).toBe(true);
    expect(q.reservationPaymentCents).toBe(q.totalCents);
    expect(q.balanceCents).toBe(0);
  });

  it("enforces minimum nights, lead time and date order", () => {
    expect(calculateQuote(V, empty, S, { start: "2027-03-10", end: "2027-03-11", today }).errors.join()).toMatch(/minimum of 2/);
    expect(calculateQuote(V, empty, S, { start: "2027-01-01", end: "2027-01-05", today }).errors.join()).toMatch(/at least 1 day/);
    expect(calculateQuote(V, empty, S, { start: "2027-03-10", end: "2027-03-09", today }).ok).toBe(false);
    expect(calculateQuote(V, empty, S, { start: "bad", end: "2027-03-09", today }).ok).toBe(false);
  });

  it("refuses to quote an unpriced vehicle", () => {
    expect(calculateQuote({ ...V, base_nightly_cents: 0 }, empty, S, base).ok).toBe(false);
  });

  it("applies season/event rules and their minimum nights", () => {
    const rule: RateRule = { id: "r", vehicle_id: null, name: "Spring event", kind: "event", start_date: "2027-03-12", end_date: "2027-03-13", nightly_cents: 40000, weekend_nightly_cents: null, min_nights: 5, priority: 10, is_active: true };
    const q = calculateQuote(V, { ...empty, rules: [rule] }, S, base);
    expect(q.rentalCents).toBe(2 * 20000 + 2 * 40000);
    expect(q.minNights).toBe(5);
    expect(q.ok).toBe(false);
  });

  it("applies fees, extras and tax on taxable lines only", () => {
    const q = calculateQuote(V, {
      rules: [],
      fees: [
        { id: "f1", vehicle_id: null, code: "cleaning", name: "Cleaning", calc: "flat", amount_cents: 15000, applies: "always", taxable: false, is_active: true },
        { id: "f2", vehicle_id: null, code: "pet", name: "Pet", calc: "flat", amount_cents: 5000, applies: "pets", taxable: true, is_active: true },
        { id: "f3", vehicle_id: null, code: "x", name: "Inactive", calc: "flat", amount_cents: 999, applies: "always", taxable: true, is_active: false },
      ],
      extras: [{ id: "e1", vehicle_id: null, name: "Chairs", calc: "per_night", amount_cents: 1000, max_qty: 2, taxable: true, is_active: true }],
      taxes: [{ id: "t", name: "Tax", rate_bps: 1000, is_active: true }],
    }, S, { ...base, extras: [{ id: "e1", qty: 5 }] });
    expect(q.feesCents).toBe(15000); // pet fee skipped, inactive skipped
    expect(q.extrasCents).toBe(1000 * 4 * 2); // qty clamped to max 2
    expect(q.taxCents).toBe(Math.round((90000 + 8000) * 0.1));
    expect(q.totalCents).toBe(90000 + 15000 + 8000 + 9800);
  });

  it("charges the pet fee per pet per night", () => {
    const fees = [{ id: "f", vehicle_id: null, code: "pet", name: "Pet fee", calc: "per_night" as const, amount_cents: 1500, applies: "pets" as const, taxable: false, is_active: true }];
    const two = calculateQuote(V, { ...empty, fees }, S, { ...base, pets: true, petCount: 2 });
    expect(two.feesCents).toBe(1500 * 4 * 2);
    expect(two.lines.find((l) => l.code === "fee:pet")?.detail).toBe("2 pets × 4 nights × $15.00");
    expect(calculateQuote(V, { ...empty, fees }, S, { ...base, pets: true }).feesCents).toBe(1500 * 4); // legacy: pets=true means one pet
    expect(calculateQuote(V, { ...empty, fees }, S, { ...base, petCount: 0 }).feesCents).toBe(0);
  });

  it("uses only the largest discount when stacking is off", () => {
    const promo: Promo = { id: "p", code: "save10", kind: "percent", amount: 1000, min_nights: null, valid_from: null, valid_to: null, max_redemptions: null, redemptions: 0, vehicle_id: null, is_active: true };
    const s = { ...S, returningCustomerBps: 500, lengthOfStayDiscounts: [{ minNights: 3, bps: 1500 }] };
    const q = calculateQuote(V, { ...empty, promo }, s, { ...base, promoCode: "save10", returningCustomer: true });
    expect(q.discountCents).toBe(13500); // 15% LOS beats 10% promo and 5% returning
    expect(q.promo).toBeNull();
    expect(q.promoError).toMatch(/cannot be combined/);
    const stacked = calculateQuote(V, { ...empty, promo }, { ...s, discountStacking: true }, { ...base, promoCode: "save10", returningCustomer: true });
    expect(stacked.discountCents).toBe(13500 + 4500 + 9000);
  });

  it("never discounts below zero", () => {
    const promo: Promo = { id: "p", code: "big", kind: "fixed", amount: 10_000_000, min_nights: null, valid_from: null, valid_to: null, max_redemptions: null, redemptions: 0, vehicle_id: null, is_active: true };
    const q = calculateQuote(V, { ...empty, promo }, S, { ...base, promoCode: "big" });
    expect(q.totalCents).toBe(0);
  });
});

describe("validatePromo", () => {
  const p: Promo = { id: "p", code: "x", kind: "percent", amount: 1000, min_nights: 3, valid_from: "2027-01-01", valid_to: "2027-06-30", max_redemptions: 1, redemptions: 0, vehicle_id: null, is_active: true };
  it("accepts a valid code", () => expect(validatePromo(p, "v1", "2027-03-10", 4)).toBeNull());
  it("rejects exhausted, expired, too-short and inactive codes", () => {
    expect(validatePromo({ ...p, redemptions: 1 }, "v1", "2027-03-10", 4)).toMatch(/fully redeemed/);
    expect(validatePromo(p, "v1", "2027-07-10", 4)).toMatch(/expired/);
    expect(validatePromo(p, "v1", "2027-03-10", 2)).toMatch(/at least 3/);
    expect(validatePromo({ ...p, is_active: false }, "v1", "2027-03-10", 4)).toMatch(/not valid/);
    expect(validatePromo({ ...p, vehicle_id: "other" }, "v1", "2027-03-10", 4)).toMatch(/does not apply/);
  });
});

describe("ruleFor", () => {
  const r = (o: Partial<RateRule>): RateRule => ({ id: "r", vehicle_id: null, name: "R", kind: "season", start_date: "2027-01-01", end_date: "2027-12-31", nightly_cents: 1, weekend_nightly_cents: null, min_nights: null, priority: 0, is_active: true, ...o });
  it("prefers higher priority, then vehicle-specific", () => {
    expect(ruleFor("2027-05-01", "v1", [r({ id: "a" }), r({ id: "b", priority: 5 })])?.id).toBe("b");
    expect(ruleFor("2027-05-01", "v1", [r({ id: "a" }), r({ id: "b", vehicle_id: "v1" })])?.id).toBe("b");
    expect(ruleFor("2027-05-01", "v1", [r({ id: "a", vehicle_id: "v2" })])).toBeNull();
    expect(ruleFor("2028-05-01", "v1", [r({ id: "a" })])).toBeNull();
  });
});

describe("cancellationRefund", () => {
  const tiers = [{ daysBefore: 30, refundBps: 10000 }, { daysBefore: 14, refundBps: 5000 }, { daysBefore: 0, refundBps: 0 }];
  it("picks the right tier", () => {
    expect(cancellationRefund(10000, 45, tiers).refundCents).toBe(10000);
    expect(cancellationRefund(10000, 20, tiers).refundCents).toBe(5000);
    expect(cancellationRefund(10000, 3, tiers).refundCents).toBe(0);
    expect(cancellationRefund(10000, 3, []).refundCents).toBe(0);
  });
});

describe("allInPrice", () => {
  const fee = (o: Partial<Fee>): Fee => ({ id: o.code ?? "f", vehicle_id: null, code: "f", name: "Fee", calc: "flat", amount_cents: 0, applies: "always", taxable: false, is_active: true, ...o });
  const fees = [
    fee({ code: "prep", name: "Preparation fee", calc: "flat", amount_cents: 25000 }),
    fee({ code: "ins", name: "Insurance fee", calc: "per_night", amount_cents: 4000 }),
    fee({ code: "pet", name: "Pet fee", calc: "per_night", amount_cents: 1500, applies: "pets" }),
    fee({ code: "deliv", name: "Delivery", calc: "per_mile", amount_cents: 300, applies: "delivery" }),
    fee({ code: "clean", name: "Optional cleaning", calc: "flat", amount_cents: 9900, applies: "optional" }),
  ];
  it("includes every mandatory fee for the minimum stay and nothing optional", () => {
    // Winnebago example: $219 × 3 + $250 prep + 3 × $40 insurance = $1,027
    const a = allInPrice({ ...V, base_nightly_cents: 21900, weekend_nightly_cents: null, min_nights: 3 }, fees, []);
    expect(a).toEqual({ nights: 3, totalCents: 102700, perNightCents: 34233 });
  });
  it("adds tax and returns null when the RV has no rate", () => {
    expect(allInPrice({ ...V, base_nightly_cents: 10000, min_nights: 1 }, [], [{ id: "t", name: "Tax", rate_bps: 1000, is_active: true }])?.totalCents).toBe(11000);
    expect(allInPrice({ ...V, base_nightly_cents: 0 }, fees, [])).toBeNull();
  });
});

describe("event pricing (Burning Man)", () => {
  const bmRule: RateRule = { id: "bm", vehicle_id: "v1", name: "Burning Man", kind: "event", start_date: "2027-08-25", end_date: "2027-09-07", nightly_cents: 150000, weekend_nightly_cents: null, min_nights: null, priority: 10, is_active: true };
  const clean: Fee = { id: "c", vehicle_id: null, code: "bm-clean", name: "Burning Man cleaning fee", calc: "flat", amount_cents: 200000, applies: "always", taxable: false, is_active: true, starts_on: "2027-08-25", ends_on: "2027-09-07" };
  const V2 = { ...V, base_nightly_cents: 29900, weekend_nightly_cents: 30900 };
  it("charges the event rate every night (weekends too) and the cleaning fee once", () => {
    const q = calculateQuote(V2, { ...empty, rules: [bmRule], fees: [clean] }, S, { start: "2027-08-25", end: "2027-09-08", today });
    expect(q.nights).toBe(14);
    expect(q.rentalCents).toBe(14 * 150000);
    expect(q.feesCents).toBe(200000);
  });
  it("charges the cleaning fee when only part of the trip overlaps, and not outside the window", () => {
    const q = calculateQuote(V2, { ...empty, rules: [bmRule], fees: [clean] }, S, { start: "2027-08-23", end: "2027-08-26", today });
    expect(q.rentalCents).toBe(29900 + 29900 + 150000); // Mon, Tue at the weekday rate, Wed at the event rate
    expect(q.feesCents).toBe(200000);
    const out = calculateQuote(V2, { ...empty, rules: [bmRule], fees: [clean] }, S, { start: "2027-09-08", end: "2027-09-11", today });
    expect(out.feesCents).toBe(0);
    expect(out.rentalCents).toBe(29900 + 29900 + 30900); // Wed, Thu, Fri (weekend)
  });
});
