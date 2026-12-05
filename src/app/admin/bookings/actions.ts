"use server";
import { adminAction, str, cents, date, int, AdminInputError } from "../_lib";
import { approveBooking, declineBooking, cancelBooking, setBookingStatus, changeBookingDates, createManualBooking } from "@/lib/booking";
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

export const modifyDates = adminAction(async (admin, fd) => {
  await changeBookingDates(str(fd, "id"), admin.id, date(fd, "start"), date(fd, "end"), cents(fd, "total") ?? undefined);
  return "Booking updated";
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
