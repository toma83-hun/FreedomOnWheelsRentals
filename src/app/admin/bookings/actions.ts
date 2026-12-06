"use server";
import { adminAction, str, cents, date, int, AdminInputError } from "../_lib";
import { approveBooking, declineBooking, cancelBooking, setBookingStatus, createManualBooking, modifyBooking, addBookingCharge, removeBookingCharge, paidCents } from "@/lib/booking";
import { one } from "@/lib/db";
import { refundPayment, recordManualPayment, captureDeposit, releaseDeposit } from "@/lib/payments";
import { deliveryNote, notifyCustomer } from "@/lib/notify";
import { q } from "@/lib/db";
import { prettyDate } from "@/lib/dates";
import { usd } from "@/lib/money";
import { audit } from "@/lib/audit";
import { redirect } from "next/navigation";

const backTo = (fd: FormData) => str(fd, "back") || `/admin/bookings/${str(fd, "id")}`;
const opts = { back: backTo, revalidate: ["/admin"] };

export const approve = adminAction(async (admin, fd) => {
  const b = await approveBooking(str(fd, "id"), admin.id);
  const full = b.reservation_payment_cents >= b.total_cents;
  const due = b.payment_due_at ? new Date(b.payment_due_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" }) + " (Pacific)" : null;
  const d = await notifyCustomer(b.customer_id, {
    subject: `Approved! Pay to confirm your trip — ${b.ref}`,
    body: `Great news: your request for ${prettyDate(b.start_date)} → ${prettyDate(b.end_date)} is approved.\n\n` +
      `${full ? "Rental payment in full" : "Reservation payment"} due now: ${usd(b.reservation_payment_cents, { cents: true })}${due ? `, by ${due}` : ""}.` +
      `${full ? "" : `\nRemaining balance: ${usd(b.total_cents - b.reservation_payment_cents, { cents: true })}${b.balance_due_date ? `, due ${prettyDate(b.balance_due_date)}` : ""}.`}` +
      `\n\nUse the button below to review the cancellation terms and pay securely. If the payment isn't made in time, the dates are released.`,
    url: `/account/bookings/${b.id}`, bookingId: b.id, dedupeKey: `approved:${b.id}`,
  });
  return `Approved ${b.ref}. ${deliveryNote(d, "The payment-link email")}`;
}, opts);

export const decline = adminAction(async (admin, fd) => {
  const b = await declineBooking(str(fd, "id"), admin.id, str(fd, "reason", 500));
  await notifyCustomer(b.customer_id, { subject: `About your request ${b.ref}`, body: `We're sorry — we can't accommodate your request for ${prettyDate(b.start_date)} → ${prettyDate(b.end_date)}.${str(fd, "reason") ? `\n\n${str(fd, "reason", 500)}` : ""}\n\nPlease reach out if other dates could work.`, url: `/account/bookings/${b.id}`, bookingId: b.id });
  return `Declined ${b.ref}`;
}, opts);

export const cancel = adminAction(async (admin, fd) => {
  const b = await cancelBooking(str(fd, "id"), admin.id, str(fd, "reason", 500), false);
  await notifyCustomer(b.customer_id, { subject: `Booking cancelled — ${b.ref}`, body: `Your booking ${b.ref} has been cancelled.${str(fd, "reason") ? ` ${str(fd, "reason", 500)}` : ""} Any refund due will be issued to your original payment method.`, url: `/account/bookings/${b.id}`, bookingId: b.id });
  return `Cancelled ${b.ref}. Issue any refund below.`;
}, opts);

export const markStatus = adminAction(async (admin, fd) => {
  const s = str(fd, "status");
  if (s !== "in_progress" && s !== "completed") throw new AdminInputError("Invalid status");
  await setBookingStatus(str(fd, "id"), admin.id, s);
  const odo = int(fd, "odometer"), gen = str(fd, "generator");
  if (odo != null || gen) {
    const col = s === "in_progress" ? ["start_odometer", "start_generator_hours"] : ["end_odometer", "end_generator_hours"];
    await q(`UPDATE bookings SET ${col[0]}=coalesce($2,${col[0]}), ${col[1]}=coalesce($3::numeric,${col[1]}) WHERE id=$1`, [str(fd, "id"), odo, gen || null]);
  }
  return s === "in_progress" ? "Marked as picked up" : "Marked as completed";
}, opts);

/** Tell the guest what changed and what they now owe (only when the owner leaves "Email the guest" ticked). */
async function tellGuest(fd: FormData, bookingId: string, change: string, total: number) {
  if (fd.get("notify") !== "on") return " The guest was not emailed.";
  const b = await one<{ customer_id: string | null; ref: string }>("SELECT customer_id, ref FROM bookings WHERE id=$1", [bookingId]);
  const paid = await paidCents(bookingId);
  const d = await notifyCustomer(b?.customer_id ?? null, {
    subject: `Your booking ${b?.ref} was updated`,
    body: `${change}\n\nNew trip total: ${usd(total, { cents: true })}. Paid so far: ${usd(paid, { cents: true })}. ${total > paid ? `Remaining: ${usd(total - paid, { cents: true })}.` : total < paid ? `You've paid ${usd(paid - total, { cents: true })} more than the new total; we'll refund the difference.` : ""}\n\nSee the itemized details on your trip page.`,
    url: `/account/bookings/${bookingId}`, bookingId,
  });
  return ` ${deliveryNote(d, "The update email")}`;
}
const refundWarning = async (id: string, total: number) => { const paid = await paidCents(id); return paid > total ? ` The guest has paid ${usd(paid - total, { cents: true })} more than the new total; refund it from Payments.` : ""; };

export const modifyDates = adminAction(async (admin, fd) => {
  const id = str(fd, "id");
  const pets = int(fd, "pet_count"), guests = int(fd, "guests");
  const r = await modifyBooking(id, admin.id, { start: date(fd, "start"), end: date(fd, "end"), petCount: pets == null ? undefined : Math.max(0, Math.min(10, pets)), guests: guests == null ? undefined : Math.max(1, Math.min(12, guests)), reprice: fd.get("reprice") === "on", newTotalCents: cents(fd, "total") ?? undefined });
  const change = `Your booking was changed: ${r.summary.replace(/(\d{4}-\d{2}-\d{2})/g, (d) => prettyDate(d)) || "details updated"}.`;
  return `Booking updated${r.summary ? ` (${r.summary})` : ""}.${await refundWarning(id, r.total)}${await tellGuest(fd, id, change, r.total)}`;
}, opts);

export const addCharge = adminAction(async (admin, fd) => {
  const id = str(fd, "id");
  const pick = str(fd, "addon");
  let label = str(fd, "label", 120), amount = cents(fd, "amount") ?? 0, kind: "extra" | "fee" | "discount" = "fee", detail: string | undefined;
  if (pick) {
    const x = await one<{ name: string; calc: string; amount_cents: number }>("SELECT name, calc, amount_cents FROM extras WHERE id=$1", [pick]);
    if (!x) throw new AdminInputError("Add-on not found");
    const b = await one<{ start_date: string; end_date: string }>("SELECT start_date, end_date FROM bookings WHERE id=$1", [id]);
    const qty = Math.max(1, int(fd, "qty") ?? 1);
    const nights = b ? Math.round((Date.parse(b.end_date) - Date.parse(b.start_date)) / 86400000) : 1;
    label = label || x.name; kind = "extra";
    if (!cents(fd, "amount")) amount = x.calc === "per_night" ? x.amount_cents * nights * qty : x.amount_cents * qty;
    if (qty > 1 || x.calc === "per_night") detail = x.calc === "per_night" ? `${nights} nights${qty > 1 ? ` × ${qty}` : ""}` : `${qty} × ${usd(x.amount_cents, { cents: true })}`;
  }
  if (fd.get("credit") === "on") { amount = -Math.abs(amount); kind = "discount"; }
  if (!label) throw new AdminInputError("Give the charge a name");
  if (!amount) throw new AdminInputError("Enter an amount");
  const r = await addBookingCharge(id, admin.id, { label, detail, amountCents: amount, kind });
  const change = amount < 0 ? `A credit was applied to your booking: ${label} (${usd(-amount, { cents: true })}).` : `${label} (${usd(amount, { cents: true })}) was added to your booking.`;
  return `${amount < 0 ? "Credit" : "Charge"} added: ${label} ${usd(amount, { cents: true })}. New total ${usd(r.total, { cents: true })}.${await refundWarning(id, r.total)}${await tellGuest(fd, id, change, r.total)}`;
}, opts);

export const removeCharge = adminAction(async (admin, fd) => {
  const id = str(fd, "id");
  const r = await removeBookingCharge(id, admin.id, str(fd, "lineId"));
  return `Removed ${r.line.label}. New total ${usd(r.total, { cents: true })}.${await refundWarning(id, r.total)}${await tellGuest(fd, id, `${r.line.label} was removed from your booking.`, r.total)}`;
}, opts);

export const saveNotes = adminAction(async (admin, fd) => {
  await q("UPDATE bookings SET internal_notes=$2, updated_at=now() WHERE id=$1", [str(fd, "id"), str(fd, "notes", 5000) || null]);
  return "Notes saved";
}, opts);

export const refund = adminAction(async (admin, fd) => {
  const amt = cents(fd, "amount");
  if (!amt) throw new AdminInputError("Enter a refund amount");
  await refundPayment(str(fd, "paymentId"), amt, str(fd, "reason", 300), admin.id);
  return `Refunded ${usd(amt, { cents: true })}`;
}, opts);

export const manualPayment = adminAction(async (admin, fd) => {
  const amt = cents(fd, "amount");
  if (!amt) throw new AdminInputError("Enter an amount");
  const method = str(fd, "method") as "cash" | "check" | "zelle" | "other";
  if (!["cash", "check", "zelle", "other"].includes(method)) throw new AdminInputError("Choose a method");
  await recordManualPayment(str(fd, "id"), amt, method, str(fd, "note", 300), admin.id);
  return "Payment recorded";
}, opts);

export const deposit = adminAction(async (admin, fd) => {
  if (str(fd, "op") === "release") { await releaseDeposit(str(fd, "paymentId"), admin.id); return "Deposit released"; }
  const amt = cents(fd, "amount");
  if (!amt) throw new AdminInputError("Enter amount to keep");
  await captureDeposit(str(fd, "paymentId"), amt, admin.id);
  return `Captured ${usd(amt, { cents: true })} from deposit`;
}, opts);

export const reviewDocument = adminAction(async (admin, fd) => {
  const status = str(fd, "status");
  if (!["approved", "rejected"].includes(status)) throw new AdminInputError("Invalid");
  await q("UPDATE documents SET status=$2, review_note=$3 WHERE id=$1", [str(fd, "docId"), status, str(fd, "note", 300) || null]);
  await audit(admin.id, `document.${status}`, "document", str(fd, "docId"));
  return `Document ${status}`;
}, opts);

export const createManual = async (fd: FormData): Promise<void> => {
  await adminAction(async (admin, f) => {
    const b = await createManualBooking({
      vehicleId: str(f, "vehicleId"), start: date(f, "start"), end: date(f, "end"), source: str(f, "source") || "phone",
      totalCents: cents(f, "total") ?? 0, depositCents: cents(f, "deposit") ?? 0, customerName: str(f, "name", 120), customerEmail: str(f, "email", 200) || undefined,
      customerPhone: str(f, "phone", 40) || undefined, externalRef: str(f, "externalRef", 100) || undefined, notes: str(f, "notes", 2000) || undefined,
    }, admin.id);
    redirect(`/admin/bookings/${b.id}?msg=${encodeURIComponent(`Created ${b.ref}`)}`);
  }, { back: () => "/admin/bookings/new" })(fd);
};
