import { describe, expect, it } from "vitest";
import { cancellationRefund, depositLabel, describeCancellationTiers } from "@/lib/pricing";
import { paymentLabel } from "@/lib/payment-labels";
import { parseName } from "../../scripts/import-photos";

const draft = [{ daysBefore: 30, refundBps: 10000 }, { daysBefore: 14, refundBps: 5000 }, { daysBefore: 0, refundBps: 0 }];

describe("cancellation terms shown to guests", () => {
  it("describes tiers in plain English", () => {
    expect(describeCancellationTiers(draft)).toEqual([
      "30 or more days before pickup: a full refund of rental payments",
      "14–29 days before pickup: a 50% refund of rental payments",
      "Less than 14 days before pickup: no refund of rental payments",
    ]);
  });
  it("adds an explicit no-refund line when the lowest tier is above 0 days", () => {
    expect(describeCancellationTiers([{ daysBefore: 7, refundBps: 10000 }])).toEqual([
      "7 or more days before pickup: a full refund of rental payments",
      "Less than 7 days before pickup: no refund of rental payments",
    ]);
  });
  it("uses the same boundaries as the refund calculation", () => {
    expect(cancellationRefund(10000, 29, draft).refundCents).toBe(5000);
    expect(cancellationRefund(10000, 14, draft).refundCents).toBe(5000);
    expect(cancellationRefund(10000, 13, draft).refundCents).toBe(0);
    expect(cancellationRefund(10000, 30, draft).refundCents).toBe(10000);
  });
});

describe("deposit and payment wording", () => {
  const fmt = (c: number) => `$${c / 100}`;
  it("never says 'Set by owner' for a $0 deposit", () => {
    expect(depositLabel(0, true, fmt)).toBe("None");
    expect(depositLabel(0, false, fmt)).toBe("$0 (not yet set by the owner)");
    expect(depositLabel(150000, false, fmt)).toBe("$1500");
  });
  it("uses plain-English payment labels", () => {
    expect(paymentLabel("full")).toBe("Rental payment in full");
    expect(paymentLabel("reservation")).toBe("Reservation payment");
    expect(paymentLabel("something_new")).toBe("something new");
  });
});

describe("photo import file names", () => {
  it("reads category and description", () => {
    expect(parseName("01-exterior-front-three-quarter.jpg")).toEqual({ category: "exterior", description: "Front three quarter" });
    expect(parseName("07_interior_rear_bathroom.JPG")).toEqual({ category: "interior", description: "Rear bathroom" });
    expect(parseName("12-awning-at-campsite.jpg")).toEqual({ category: "other", description: "Awning at campsite" });
  });
});
