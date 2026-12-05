import { describe, expect, it } from "vitest";
import { calculateQuote, priceNight, type PricingSettings, type RateRule, type VehiclePricing } from "@/lib/pricing";

const V: VehiclePricing = {
  id: "v1", base_nightly_cents: 20000, weekend_nightly_cents: 25000, min_nights: 2, max_nights: null,
  included_miles_per_night: 100, extra_mile_cents: 45, generator_hours_per_night: null, extra_generator_hour_cents: 0, security_deposit_cents: 100000,
};
const S: PricingSettings = { reservationPaymentBps: 3000, balanceDueDaysBefore: 14, returningCustomerBps: 0, lengthOfStayDiscounts: [], discountStacking: false, minLeadDays: 1, maxAdvanceDays: 540 };
const holiday: RateRule = { id: "r1", vehicle_id: null, name: "Spring break", kind: "holiday", start_date: "2027-03-10", end_date: "2027-03-20", nightly_cents: 30000, weekend_nightly_cents: 35000, min_nights: 3, priority: 10, is_active: true };
const empty = { rules: [], fees: [], extras: [], taxes: [] };
// 2027-03-10 is a Wednesday: nights Wed, Thu, Fri, Sat.
const base = { start: "2027-03-10", end: "2027-03-14", today: "2027-01-01" };

describe("per-night price overrides", () => {
  it("an override beats the holiday rule and the weekend rate for that night only", () => {
    const ov = new Map([["2027-03-12", 18000]]);
    expect(priceNight("2027-03-12", V, [holiday], ov)).toMatchObject({ cents: 18000, defaultCents: 35000, override: true, rule: null, weekend: false });
    expect(priceNight("2027-03-11", V, [holiday], ov)).toMatchObject({ cents: 30000, override: false, rule: "Spring break" });
  });

  it("itemizes a stay that spans standard, weekend, holiday and custom nights", () => {
    const q = calculateQuote(V, { ...empty, rules: [{ ...holiday, start_date: "2027-03-13", end_date: "2027-03-13", min_nights: null }], overrides: [{ night: "2027-03-11", price_cents: 19900 }] }, S, base);
    expect(q.ok).toBe(true);
    expect(q.nightly.map((n) => n.cents)).toEqual([20000, 19900, 25000, 35000]);
    expect(q.rentalCents).toBe(99900);
    const labels = q.lines.filter((l) => l.kind === "rental").map((l) => `${l.label}=${l.amountCents}`);
    expect(labels).toEqual(["Nightly rate=20000", "Special nightly rate=19900", "Weekend nights=25000", "Spring break (weekend)=35000"]);
    expect(q.lines.filter((l) => l.kind === "rental").reduce((s, l) => s + l.amountCents, 0)).toBe(q.rentalCents);
  });

  it("overrides do not lift the rule's minimum-night requirement for other nights", () => {
    const q = calculateQuote(V, { ...empty, rules: [holiday], overrides: [{ night: "2027-03-10", price_cents: 10000 }] }, S, { ...base, end: "2027-03-12" });
    expect(q.minNights).toBe(3);
    expect(q.ok).toBe(false);
  });
});

describe("last-minute discount", () => {
  const LM = { ...S, lastMinuteDays: 7, lastMinuteBps: 1000 };
  it("applies within the window, only to nights without a custom price", () => {
    const q = calculateQuote(V, { ...empty, overrides: [{ night: "2027-03-12", price_cents: 15000 }] }, LM, { ...base, today: "2027-03-05" });
    const d = q.lines.find((l) => l.code === "last_minute");
    expect(d?.amountCents).toBe(-Math.round((20000 + 20000 + 25000) * 0.1));
    expect(q.totalCents).toBe(20000 + 20000 + 15000 + 25000 - 6500);
  });
  it("does not apply outside the window or when switched off", () => {
    expect(calculateQuote(V, empty, LM, { ...base, today: "2027-03-01" }).lines.some((l) => l.code === "last_minute")).toBe(false);
    expect(calculateQuote(V, empty, S, { ...base, today: "2027-03-05" }).lines.some((l) => l.code === "last_minute")).toBe(false);
  });
  it("competes with other discounts when stacking is off (largest wins)", () => {
    const q = calculateQuote(V, empty, { ...LM, lengthOfStayDiscounts: [{ minNights: 3, bps: 500 }] }, { ...base, today: "2027-03-05" });
    expect(q.lines.filter((l) => l.kind === "discount").map((l) => l.code)).toEqual(["last_minute"]);
  });
});
