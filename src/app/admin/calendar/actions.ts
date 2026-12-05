"use server";
import { adminAction, str, date, cents, AdminInputError, revalidatePublic } from "../_lib";
import { addBlock, removeBlock, getVehicle, loadPricingData } from "@/lib/booking";
import { priceNight } from "@/lib/pricing";
import { q, tx } from "@/lib/db";
import { audit } from "@/lib/audit";
import { addDays, todayLA } from "@/lib/dates";

const back = (fd: FormData) => `/admin/calendar?vehicle=${encodeURIComponent(str(fd, "vehicleId") || str(fd, "vehicleSel"))}&month=${encodeURIComponent(str(fd, "month"))}`;
const MAX_PRICE_CENTS = 10_000_000; // $100,000 per night: a typo guard, not a business rule

/** Selected nights from the calendar: "2027-01-03,2027-01-04,…". Past nights and anything over two years out are refused. */
function selectedDates(fd: FormData): string[] {
  const raw = str(fd, "dates", 20000).split(",").map((s) => s.trim()).filter(Boolean);
  const today = todayLA(), limit = addDays(today, 731);
  const out = [...new Set(raw)].sort();
  if (!out.length) throw new AdminInputError("Select at least one night");
  if (out.length > 400) throw new AdminInputError("Select at most 400 nights at a time");
  for (const d of out) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) throw new AdminInputError("Invalid date in selection");
    if (d < today) throw new AdminInputError("Past nights can't be changed");
    if (d > limit) throw new AdminInputError("Prices can be set up to two years ahead");
  }
  return out;
}

/** Contiguous runs of nights → [start, endExclusive] ranges. */
function runs(dates: string[]): [string, string][] {
  const out: [string, string][] = [];
  for (const d of dates) {
    const last = out[out.length - 1];
    if (last && last[1] === d) last[1] = addDays(d, 1);
    else out.push([d, addDays(d, 1)]);
  }
  return out;
}

export const block = adminAction(async (admin, fd) => {
  const kind = str(fd, "kind");
  if (!["blocked", "maintenance", "external"].includes(kind)) throw new AdminInputError("Choose a block type");
  const dates = str(fd, "dates") ? selectedDates(fd) : null;
  // Legacy start/end fields are still accepted (checkout date exclusive).
  const ranges = dates ? runs(dates) : [[date(fd, "start"), date(fd, "end")] as [string, string]];
  for (const [s, e] of ranges) await addBlock(str(fd, "vehicleId"), s, e, kind as "blocked" | "maintenance" | "external", str(fd, "label", 200), admin.id);
  revalidatePublic();
  return ranges.length > 1 ? `${ranges.length} date ranges blocked` : "Dates blocked";
}, { back });

export const unblock = adminAction(async (admin, fd) => {
  await removeBlock(str(fd, "blockId"), admin.id);
  revalidatePublic();
  return "Dates unblocked";
}, { back });

/**
 * Per-night prices from the calendar.
 *  op=set     every selected night costs `amount` dollars
 *  op=adjust  raise or lower each night's CURRENT price by `amount` (% or $), e.g. -10 % for a slow week
 *  op=reset   remove custom prices so the nights follow the base/weekend/seasonal/holiday rules again
 * Saved immediately and used by the next quote. Existing bookings keep the price stored on the booking.
 */
export const setPrices = adminAction(async (admin, fd) => {
  const vehicleId = str(fd, "vehicleId");
  const v = await getVehicle(vehicleId);
  if (!v) throw new AdminInputError("Choose an RV");
  const dates = selectedDates(fd);
  const op = str(fd, "op");
  const data = await loadPricingData(vehicleId);
  const current = new Map(data.overrides.map((o) => [o.night, o.price_cents]));
  const before = dates.map((d) => priceNight(d, v, data.rules, current));
  let after: { date: string; cents: number | null }[];
  if (op === "reset") after = dates.map((d) => ({ date: d, cents: null }));
  else if (op === "set") {
    const c = cents(fd, "amount");
    if (c == null || c <= 0 || c > MAX_PRICE_CENTS) throw new AdminInputError("Enter a nightly price greater than $0");
    after = dates.map((d) => ({ date: d, cents: c }));
  } else if (op === "adjust") {
    const n = Number(str(fd, "amount"));
    const unit = str(fd, "unit"), dir = str(fd, "direction") === "down" ? -1 : 1;
    if (!Number.isFinite(n) || n <= 0) throw new AdminInputError("Enter an amount to adjust by");
    if (unit === "pct" && n > 100 && dir < 0) throw new AdminInputError("A discount can't be more than 100%");
    after = before.map((b) => ({ date: b.date, cents: Math.round(unit === "pct" ? b.cents * (1 + (dir * n) / 100) : b.cents + dir * Math.round(n * 100)) }));
    const bad = after.find((a) => (a.cents ?? 0) <= 0 || (a.cents ?? 0) > MAX_PRICE_CENTS);
    if (bad) throw new AdminInputError(`That would make ${bad.date} cost $${((bad.cents ?? 0) / 100).toFixed(2)}. Nothing was changed.`);
  } else throw new AdminInputError("Choose what to do with the selected nights");

  await tx(async (c) => {
    for (const a of after) {
      if (a.cents == null) await q("DELETE FROM nightly_prices WHERE vehicle_id=$1 AND night=$2", [vehicleId, a.date], c);
      else await q(`INSERT INTO nightly_prices(vehicle_id, night, price_cents, updated_by) VALUES ($1,$2,$3,$4)
                    ON CONFLICT (vehicle_id, night) DO UPDATE SET price_cents=EXCLUDED.price_cents, updated_by=EXCLUDED.updated_by, updated_at=now()`, [vehicleId, a.date, a.cents, admin.id], c);
    }
    await audit(admin.id, `pricing.calendar_${op}`, "vehicle", vehicleId, {
      op, unit: str(fd, "unit") || undefined, direction: str(fd, "direction") || undefined, amount: str(fd, "amount") || undefined,
      changes: before.map((b, i) => ({ date: b.date, from: b.cents, to: after[i].cents ?? b.defaultCents })),
    }, null, c);
  });
  revalidatePublic();
  const n = dates.length;
  return op === "reset" ? `${n} night${n > 1 ? "s" : ""} reset to standard pricing` : `Price updated for ${n} night${n > 1 ? "s" : ""}. New quotes use it now; existing bookings keep their price.`;
}, { back });

/** The RV's default weekday and Fri/Sat rates (the same fields as Fleet → Rates & rules), editable next to the calendar. */
export const saveDefaultRates = adminAction(async (admin, fd) => {
  const vehicleId = str(fd, "vehicleId");
  const base = cents(fd, "base_nightly"), weekend = cents(fd, "weekend_nightly");
  if (base == null || base <= 0 || base > MAX_PRICE_CENTS) throw new AdminInputError("Enter a weekday nightly rate greater than $0");
  if (weekend != null && (weekend <= 0 || weekend > MAX_PRICE_CENTS)) throw new AdminInputError("Fri/Sat rate must be greater than $0, or blank");
  const old = await q<{ base_nightly_cents: number; weekend_nightly_cents: number | null }>("SELECT base_nightly_cents, weekend_nightly_cents FROM vehicles WHERE id=$1", [vehicleId]);
  if (!old.length) throw new AdminInputError("Choose an RV");
  await q("UPDATE vehicles SET base_nightly_cents=$2, weekend_nightly_cents=$3, updated_at=now() WHERE id=$1", [vehicleId, base, weekend]);
  await audit(admin.id, "pricing.default_rates", "vehicle", vehicleId, { from: old[0], to: { base_nightly_cents: base, weekend_nightly_cents: weekend } });
  revalidatePublic();
  return "Standard rates saved";
}, { back });
