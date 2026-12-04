"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser, clientIp, destroySession } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { BookingError, cancelBooking } from "@/lib/booking";
import { PaymentError, startCheckout, completeSimulatedPayment, type PaymentPurpose } from "@/lib/payments";
import { ensureAgreement, signAgreement } from "@/lib/agreements";
import { notifyOwner } from "@/lib/notify";
import { newKey, putFile, sniff } from "@/lib/storage";
import { sha256 } from "@/lib/crypto";
import { rateLimit } from "@/lib/ratelimit";
import { audit } from "@/lib/audit";

type R = { error?: string; ok?: boolean } | null;

async function ownBooking(userId: string, bookingId: string) {
  const b = await one<{ id: string; ref: string; status: string; customer_id: string }>("SELECT id, ref, status, customer_id FROM bookings WHERE id=$1", [bookingId]);
  if (!b || b.customer_id !== userId) throw new BookingError("Booking not found.");
  return b;
}

export async function pay(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  const bookingId = String(fd.get("bookingId"));
  const purpose = String(fd.get("purpose")) as PaymentPurpose;
  if (!["reservation", "balance", "full", "deposit_hold", "deposit_charge"].includes(purpose)) return { error: "Invalid payment." };
  let url: string;
  try {
    url = await startCheckout(bookingId, purpose, user.id, user.email);
  } catch (e) {
    if (e instanceof PaymentError) return { error: e.message };
    throw e;
  }
  redirect(url);
}

export async function simulatePay(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("paymentId"));
  const res = await completeSimulatedPayment(id, user.id);
  redirect(`/account/bookings/${res.payment.booking_id}?paid=1`);
}

export async function cancelMyBooking(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  const id = String(fd.get("bookingId"));
  const reason = String(fd.get("reason") ?? "").slice(0, 500);
  try {
    const b = await cancelBooking(id, user.id, reason, true);
    await notifyOwner({ subject: `Cancellation — ${b.ref}`, body: `${user.name} cancelled booking ${b.ref}.${reason ? ` Reason: ${reason}` : ""} Review any refund due under your cancellation policy.`, url: `/admin/bookings/${id}`, bookingId: id, dedupeKey: `cancel:${id}` });
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/account/bookings/${id}`);
  return { ok: true };
}

export async function openAgreement(fd: FormData) {
  const user = await requireUser();
  const id = String(fd.get("bookingId"));
  const b = await ownBooking(user.id, id);
  if (!["confirmed", "approved", "in_progress"].includes(b.status)) throw new BookingError("Agreement not available yet.");
  const a = await ensureAgreement(id);
  redirect(`/account/agreements/${a.id}`);
}

export async function sign(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  const id = String(fd.get("agreementId"));
  try {
    await signAgreement(id, user.id, { name: String(fd.get("name") ?? ""), signature: String(fd.get("signature") ?? ""), consent: fd.get("consent") === "on", ip: await clientIp(), ua: String(fd.get("ua") ?? ""), bodyHash: String(fd.get("hash") ?? "") });
  } catch (e) {
    return { error: (e as Error).message };
  }
  const a = await one<{ booking_id: string; ref: string }>("SELECT a.booking_id, b.ref FROM agreements a JOIN bookings b ON b.id=a.booking_id WHERE a.id=$1", [id]);
  await notifyOwner({ subject: `Agreement signed — ${a?.ref}`, body: `${user.name} signed the rental agreement.`, url: `/admin/bookings/${a?.booking_id}`, bookingId: a?.booking_id, dedupeKey: `signed:${id}` });
  redirect(`/account/bookings/${a?.booking_id}?signed=1`);
}

const MAX = 10 * 1024 * 1024;
export async function uploadDocument(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  if (!(await rateLimit(`upload:${user.id}`, 20, 3600)).ok) return { error: "Too many uploads. Please try later." };
  const bookingId = String(fd.get("bookingId"));
  const kind = z.enum(["drivers_license", "insurance", "other"]).safeParse(fd.get("kind"));
  if (!kind.success) return { error: "Choose a document type." };
  await ownBooking(user.id, bookingId);
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file to upload." };
  if (file.size > MAX) return { error: "Files must be 10 MB or smaller." };
  const buf = Buffer.from(await file.arrayBuffer());
  const type = sniff(buf);
  if (!type) return { error: "Please upload a JPG, PNG, WEBP, HEIC or PDF file." };
  const key = newKey("private", type.ext);
  await putFile(key, buf);
  const d = await one<{ id: string }>("INSERT INTO documents(user_id, booking_id, kind, filename, storage_key, mime, bytes, sha256) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
    [user.id, bookingId, kind.data, file.name.replace(/[^\w.\- ]/g, "_").slice(0, 120), key, type.mime, buf.length, sha256(buf)]);
  await audit(user.id, "document.upload", "document", d!.id, { kind: kind.data });
  await notifyOwner({ subject: "New document uploaded", body: `${user.name} uploaded a ${kind.data.replace("_", " ")}.`, url: `/admin/bookings/${bookingId}`, bookingId, dedupeKey: `doc:${d!.id}` });
  revalidatePath(`/account/bookings/${bookingId}`);
  return { ok: true };
}

export async function updateProfile(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  const p = z.object({ name: z.string().trim().min(2).max(120), phone: z.string().trim().max(40) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Please enter your name." };
  const consent = fd.get("marketing") === "on";
  await q("UPDATE users SET name=$2, phone=$3, marketing_consent=$4, marketing_consent_at=CASE WHEN $4 AND NOT marketing_consent THEN now() WHEN NOT $4 THEN NULL ELSE marketing_consent_at END, updated_at=now() WHERE id=$1", [user.id, p.data.name, p.data.phone || null, consent]);
  await audit(user.id, "user.profile_update", "user", user.id, { marketing: consent });
  revalidatePath("/account");
  return { ok: true };
}

/** Customer-initiated deletion: anonymise personal data. Booking/financial records are kept (required for tax/accounting) but de-identified. */
export async function deleteMyAccount(_: R, fd: FormData): Promise<R> {
  const user = await requireUser();
  if (fd.get("confirm") !== "DELETE") return { error: 'Type DELETE to confirm.' };
  const open = await one<{ n: number }>("SELECT count(*)::int n FROM bookings WHERE customer_id=$1 AND status IN ('requested','approved','confirmed','in_progress')", [user.id]);
  if (open?.n) return { error: "You have an active booking. Please cancel it or contact us before deleting your account." };
  const { anonymiseUser } = await import("@/lib/privacy");
  await anonymiseUser(user.id, user.id);
  await destroySession();
  redirect("/?deleted=1");
}
