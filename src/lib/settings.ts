import "server-only";
import { pool, q, type Db } from "./db";
import type { PricingSettings } from "./pricing";

export type BusinessSettings = {
  name: string;
  legalName: string;
  slogan: string;
  phone: string;          // empty = not shown
  email: string;
  streetAddress: string;  // empty = service-area business (address hidden)
  locality: string;
  region: string;
  postalCode: string;
  country: string;
  serviceArea: string[];
  pickupLocationNote: string;
  hours: string;
  social: { facebook?: string; instagram?: string; youtube?: string; tiktok?: string };
  latitude?: number | null;
  longitude?: number | null;
};

export type BookingSettings = {
  holdHours: number;                 // how long a request holds dates awaiting owner decision
  paymentWindowHours: number;        // after approval, time to pay the reservation payment
  autoConfirm: boolean;              // false = owner approval workflow
  requireDriversLicense: boolean;
  requireInsuranceProof: boolean;    // owner-configurable insurance requirement
  insuranceRequirementText: string;  // shown to customers; written by owner
  minDriverAge: number | null;          // null = not yet set by the owner (nothing is shown publicly)
  pickupWindow: string;
  returnWindow: string;
  cancellationTiers: { daysBefore: number; refundBps: number }[];
  cancellationPolicyText: string;
  policiesApproved: boolean;         // legal/policy copy approved by owner
  directBookingEnabled: boolean;     // owner's master switch for online booking requests on the live site
  fuelPolicyText: string;            // fuel/propane return rule shown to guests once policies are approved
};

export type PaymentSettings = {
  depositMethod: "authorization" | "charge_and_refund" | "manual";
  depositCollectDaysBefore: number;  // when the deposit hold/charge is requested
  depositReleaseHours: number;       // deposit returned within N hours after drop-off, minus fees owed
};

export type SiteSettings = {
  pricingConfirmed: boolean;         // false = show "preview pricing" notice
  announcement: string;
  generatorClaimConfirmed: boolean;  // gates "unlimited generator" marketing language
};

export type AllSettings = {
  business: BusinessSettings;
  booking: BookingSettings;
  pricing: PricingSettings;
  payment: PaymentSettings;
  site: SiteSettings;
};

export const DEFAULT_SETTINGS: AllSettings = {
  business: {
    name: "FreedomOnWheels Rentals",
    legalName: "FreedomOnWheels Rentals Corp.",
    slogan: "Your Road. Your Adventure. Your Freedom.",
    phone: "",
    email: "",
    streetAddress: "",
    locality: "San Marcos",
    region: "CA",
    postalCode: "",
    country: "US",
    serviceArea: ["San Diego County", "North County San Diego", "Carlsbad", "Oceanside", "Escondido", "Vista", "Southern California"],
    pickupLocationNote: "Pickup in San Marcos, CA. Exact address is shared after your reservation is confirmed.",
    hours: "",
    social: {},
    latitude: null,
    longitude: null,
  },
  booking: {
    holdHours: 48,
    paymentWindowHours: 48,
    autoConfirm: false,
    requireDriversLicense: true,
    requireInsuranceProof: false,
    insuranceRequirementText: "",
    minDriverAge: null,
    pickupWindow: "",
    returnWindow: "",
    // DRAFT example tiers — owner must set the real policy before launch.
    cancellationTiers: [
      { daysBefore: 30, refundBps: 10000 },
      { daysBefore: 14, refundBps: 5000 },
      { daysBefore: 0, refundBps: 0 },
    ],
    cancellationPolicyText: "",
    policiesApproved: false,
    directBookingEnabled: false,
    // DRAFT proposed by the owner's brief, not approved; shown to guests only once policies are approved.
    fuelPolicyText: "Return the RV with the fuel and propane at the same levels as at pickup.",
  },
  pricing: {
    reservationPaymentBps: 3000,
    balanceDueDaysBefore: 14,
    returningCustomerBps: 0,
    lengthOfStayDiscounts: [],
    discountStacking: false,
    minLeadDays: 2,
    maxAdvanceDays: 365,
    lastMinuteDays: 0,
    lastMinuteBps: 0,
  },
  payment: {
    depositMethod: "authorization",
    depositCollectDaysBefore: 1,
    depositReleaseHours: 72,
  },
  site: {
    pricingConfirmed: false,
    announcement: "",
    generatorClaimConfirmed: false,
  },
};

export async function getSettings(db: Db = pool): Promise<AllSettings> {
  const rows = await q<{ key: keyof AllSettings; value: Record<string, unknown> }>("SELECT key, value FROM settings", [], db);
  const out = structuredClone(DEFAULT_SETTINGS) as AllSettings;
  for (const r of rows) {
    if (r.key in out) Object.assign(out[r.key] as object, r.value);
  }
  return out;
}

export async function saveSettings<K extends keyof AllSettings>(key: K, value: Partial<AllSettings[K]>) {
  await q(
    `INSERT INTO settings(key, value) VALUES ($1, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = settings.value || EXCLUDED.value, updated_at = now()`,
    [key, JSON.stringify(value)],
  );
}

export function siteMode(): "preview" | "live" {
  return process.env.SITE_MODE === "live" ? "live" : "preview";
}
export function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}
