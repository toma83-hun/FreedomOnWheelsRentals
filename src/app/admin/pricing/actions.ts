"use server";
import { adminAction, str, int, cents, bool, date, AdminInputError, revalidatePublic } from "../_lib";
import { q } from "@/lib/db";
import { saveSettings } from "@/lib/settings";
import { audit } from "@/lib/audit";

const back = () => "/admin/pricing";
const vehicleOrNull = (fd: FormData) => str(fd, "vehicle_id") || null;
const pctToBps = (fd: FormData, k: string) => { const v = str(fd, k); if (v === "") return 0; const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > 100) throw new AdminInputError(`${k}: enter a percentage 0–100`); return Math.round(n * 100); };

export const saveRule = adminAction(async (admin, fd) => {
  const id = str(fd, "rid");
  const kind = str(fd, "kind");
  if (!["season", "event", "holiday"].includes(kind)) throw new AdminInputError("Choose a type");
  const vals = [vehicleOrNull(fd), str(fd, "name", 100) || kind, kind, date(fd, "start_date"), date(fd, "end_date"), cents(fd, "nightly"), cents(fd, "weekend"), int(fd, "min_nights"), int(fd, "priority") ?? (kind === "season" ? 0 : 10), bool(fd, "is_active")];
  if (id) await q("UPDATE rate_rules SET vehicle_id=$2, name=$3, kind=$4, start_date=$5, end_date=$6, nightly_cents=$7, weekend_nightly_cents=$8, min_nights=$9, priority=$10, is_active=$11 WHERE id=$1", [id, ...vals]);
  else await q("INSERT INTO rate_rules(vehicle_id, name, kind, start_date, end_date, nightly_cents, weekend_nightly_cents, min_nights, priority, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)", vals);
  await audit(admin.id, "pricing.rule_save", "rate_rule", id || null, { name: vals[1] });
  revalidatePublic();
  return "Rate rule saved";
}, { back });

const feeDate = (fd: FormData, k: string) => { const v = str(fd, k, 10); if (!v) return null; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new AdminInputError("Invalid fee date"); return v; };

export const saveFee = adminAction(async (admin, fd) => {
  const id = str(fd, "fid");
  const calc = str(fd, "calc");
  if (!["flat", "per_night", "per_mile", "percent"].includes(calc)) throw new AdminInputError("Invalid calculation");
  const amount = calc === "percent" ? pctToBps(fd, "amount") : cents(fd, "amount") ?? 0;
  const vals = [vehicleOrNull(fd), str(fd, "code", 40) || "fee", str(fd, "name", 100), calc, amount, str(fd, "applies") || "always", bool(fd, "taxable"), bool(fd, "is_active"), str(fd, "description", 300) || null, feeDate(fd, "starts_on"), feeDate(fd, "ends_on")];
  if (vals[9] && vals[10] && String(vals[10]) < String(vals[9])) throw new AdminInputError("The fee's last date must be on or after its first date");
  if (id) await q("UPDATE fees SET vehicle_id=$2, code=$3, name=$4, calc=$5, amount_cents=$6, applies=$7, taxable=$8, is_active=$9, description=$10, starts_on=$11, ends_on=$12 WHERE id=$1", [id, ...vals]);
  else await q("INSERT INTO fees(vehicle_id, code, name, calc, amount_cents, applies, taxable, is_active, description, starts_on, ends_on) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)", vals);
  await audit(admin.id, "pricing.fee_save", "fee", id || null, { name: vals[2], amount });
  revalidatePublic();
  return "Fee saved";
}, { back });

export const saveExtra = adminAction(async (admin, fd) => {
  const id = str(fd, "xid");
  const vals = [vehicleOrNull(fd), str(fd, "name", 100), str(fd, "description", 300) || null, str(fd, "calc") || "flat", cents(fd, "amount") ?? 0, int(fd, "max_qty") ?? 1, bool(fd, "taxable"), bool(fd, "is_active")];
  if (!vals[1]) throw new AdminInputError("Name required");
  if (id) await q("UPDATE extras SET vehicle_id=$2, name=$3, description=$4, calc=$5, amount_cents=$6, max_qty=$7, taxable=$8, is_active=$9 WHERE id=$1", [id, ...vals]);
  else await q("INSERT INTO extras(vehicle_id, name, description, calc, amount_cents, max_qty, taxable, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", vals);
  await audit(admin.id, "pricing.extra_save", "extra", id || null, { name: vals[1] });
  revalidatePublic();
  return "Extra saved";
}, { back });

export const saveTax = adminAction(async (admin, fd) => {
  const id = str(fd, "tid");
  const vals = [str(fd, "name", 120), pctToBps(fd, "rate"), bool(fd, "is_active")];
  if (id) await q("UPDATE taxes SET name=$2, rate_bps=$3, is_active=$4 WHERE id=$1", [id, ...vals]);
  else await q("INSERT INTO taxes(name, rate_bps, is_active) VALUES ($1,$2,$3)", vals);
  await audit(admin.id, "pricing.tax_save", "tax", id || null, { rate: vals[1] });
  return "Tax saved";
}, { back });

export const savePromo = adminAction(async (admin, fd) => {
  const id = str(fd, "pid");
  const kind = str(fd, "kind") === "fixed" ? "fixed" : "percent";
  const amount = kind === "percent" ? pctToBps(fd, "amount") : cents(fd, "amount") ?? 0;
  const code = str(fd, "code", 40).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!code) throw new AdminInputError("Code required");
  const vals = [code, str(fd, "description", 200) || null, kind, amount, int(fd, "min_nights"), str(fd, "valid_from") || null, str(fd, "valid_to") || null, int(fd, "max_redemptions"), vehicleOrNull(fd), bool(fd, "is_active")];
  if (id) await q("UPDATE promo_codes SET code=$2, description=$3, kind=$4, amount=$5, min_nights=$6, valid_from=$7, valid_to=$8, max_redemptions=$9, vehicle_id=$10, is_active=$11 WHERE id=$1", [id, ...vals]);
  else await q("INSERT INTO promo_codes(code, description, kind, amount, min_nights, valid_from, valid_to, max_redemptions, vehicle_id, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)", vals);
  await audit(admin.id, "pricing.promo_save", "promo", id || null, { code });
  return "Promo code saved";
}, { back });

export const deleteRow = adminAction(async (admin, fd) => {
  const table = { rule: "rate_rules", fee: "fees", extra: "extras", tax: "taxes", promo: "promo_codes" }[str(fd, "type")];
  if (!table) throw new AdminInputError("Invalid");
  if (table === "promo_codes") await q("UPDATE promo_codes SET is_active=false WHERE id=$1", [str(fd, "rowId")]);
  else await q(`DELETE FROM ${table} WHERE id=$1`, [str(fd, "rowId")]);
  await audit(admin.id, "pricing.delete", table, str(fd, "rowId"));
  revalidatePublic();
  return table === "promo_codes" ? "Promo code deactivated (kept for history)" : "Deleted";
}, { back });

export const savePolicy = adminAction(async (admin, fd) => {
  const los = str(fd, "los", 500).split("\n").map((l) => l.match(/^\s*(\d+)\s*[:=]\s*([\d.]+)\s*%?\s*$/)).filter(Boolean).map((m) => ({ minNights: Number(m![1]), bps: Math.round(Number(m![2]) * 100) }));
  await saveSettings("pricing", {
    reservationPaymentBps: pctToBps(fd, "reservation_pct"), balanceDueDaysBefore: int(fd, "balance_days") ?? 14, returningCustomerBps: pctToBps(fd, "returning_pct"),
    lengthOfStayDiscounts: los, discountStacking: bool(fd, "stacking"), minLeadDays: int(fd, "min_lead") ?? 1, maxAdvanceDays: int(fd, "max_advance") ?? 365,
    lastMinuteDays: int(fd, "last_minute_days") ?? 0, lastMinuteBps: pctToBps(fd, "last_minute_pct"),
  });
  await saveSettings("site", { pricingConfirmed: bool(fd, "pricing_confirmed") });
  await audit(admin.id, "settings.pricing", "settings", "pricing");
  revalidatePublic();
  return "Payment schedule & discounts saved";
}, { back });
