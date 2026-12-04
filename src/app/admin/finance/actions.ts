"use server";
import { adminAction, str, cents, date, int, AdminInputError } from "../_lib";
import { q } from "@/lib/db";
import { audit } from "@/lib/audit";

const back = (fd: FormData) => `/admin/finance?period=${str(fd, "period") || "30d"}`;

export const addExpense = adminAction(async (admin, fd) => {
  const amt = cents(fd, "amount");
  if (amt == null) throw new AdminInputError("Enter an amount");
  await q("INSERT INTO expenses(vehicle_id, category, description, amount_cents, incurred_on, recurring) VALUES ($1,$2,$3,$4,$5,$6)",
    [str(fd, "vehicle_id") || null, str(fd, "category", 60) || "Other", str(fd, "description", 300) || null, amt, date(fd, "incurred_on"), str(fd, "recurring") || null]);
  await audit(admin.id, "expense.add", "expense", null, { amt });
  return "Expense added";
}, { back });

export const deleteExpense = adminAction(async (admin, fd) => {
  await q("DELETE FROM expenses WHERE id=$1", [str(fd, "expenseId")]);
  await audit(admin.id, "expense.delete", "expense", str(fd, "expenseId"));
  return "Expense deleted";
}, { back });

export const saveOwner = adminAction(async (admin, fd) => {
  const share = int(fd, "share_pct");
  if (share == null || share < 0 || share > 100) throw new AdminInputError("Owner share must be 0–100%");
  const id = str(fd, "ownerId");
  const vals = [str(fd, "name", 120), str(fd, "email", 200) || null, str(fd, "phone", 40) || null, share * 100, str(fd, "payout_notes", 500) || null];
  if (id) await q("UPDATE vehicle_owners SET name=$2, email=$3, phone=$4, owner_share_bps=$5, payout_notes=$6 WHERE id=$1", [id, ...vals]);
  else await q("INSERT INTO vehicle_owners(name, email, phone, owner_share_bps, payout_notes) VALUES ($1,$2,$3,$4,$5)", vals);
  await audit(admin.id, "owner.save", "vehicle_owner", id || null, { share });
  return "Vehicle owner saved";
}, { back });

export const recordPayout = adminAction(async (admin, fd) => {
  const amt = cents(fd, "amount");
  if (!amt) throw new AdminInputError("Enter an amount");
  await q("INSERT INTO owner_payouts(owner_id, period_start, period_end, amount_cents, status, paid_at, note) VALUES ($1,$2,$3,$4,'paid', now(), $5)",
    [str(fd, "ownerId"), date(fd, "period_start"), date(fd, "period_end"), amt, str(fd, "note", 300) || null]);
  await audit(admin.id, "owner.payout", "vehicle_owner", str(fd, "ownerId"), { amt });
  return "Payout recorded";
}, { back });
