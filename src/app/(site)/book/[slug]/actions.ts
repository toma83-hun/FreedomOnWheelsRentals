"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getUser, clientIp, issueSignInLink, SIGNIN_LINK_HOURS } from "@/lib/auth";
import { BookingError, createBookingRequest, getVehicle } from "@/lib/booking";
import { isUniqueViolation, one, q } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notifyCustomer, notifyOwner } from "@/lib/notify";
import { rateLimit } from "@/lib/ratelimit";
import { prettyDate } from "@/lib/dates";
import { usd } from "@/lib/money";

const Schema = z.object({
  vehicleId: z.string().uuid(),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guests: z.coerce.number().int().min(1).max(12),
  phone: z.string().trim().min(7).max(40),
  message: z.string().trim().max(2000).optional(),
  promo: z.string().trim().max(40).optional(),
  pets: z.string().optional(),
  extras: z.string().max(2000).optional(),
  expectedTotal: z.coerce.number().int().min(0).optional(),
});
const GuestSchema = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().toLowerCase().email().max(200) });

export type RequestState = { error?: string; signIn?: string; sent?: { ref: string; email: string; approved: boolean } } | null;

/** Guest checkout: find or create the guest's account from the email they typed. Never signs anyone in. */
async function guestAccount(fd: FormData, phone: string): Promise<{ id: string; name: string } | { error: string; signIn?: string }> {
  const g = GuestSchema.safeParse({ name: fd.get("name"), email: fd.get("email") });
  if (!g.success) return { error: "Please enter your full name and a valid email address." };
  const existing = await one<{ id: string; name: string; password_hash: string | null; role: string; deleted_at: string | null }>(
    "SELECT id, name, password_hash, role, deleted_at FROM users WHERE lower(email)=$1", [g.data.email]);
  if (existing?.deleted_at) return { error: "We can't take a request for this email online. Please contact us." };
  // An account that has a password must sign in first, so nobody can attach bookings to someone else's account by email alone.
  if (existing && (existing.password_hash || existing.role !== "customer")) return { error: "You already have an account with this email. Please sign in to send your request.", signIn: "1" };
  if (existing) {
    // Passwordless account (an earlier guest request, or created by the owner): add the booking to it. Name is not changed.
    await q("UPDATE users SET phone=coalesce(phone, $2) WHERE id=$1", [existing.id, phone]);
    return { id: existing.id, name: existing.name };
  }
  try {
    const u = (await one<{ id: string }>("INSERT INTO users(email, name, phone) VALUES ($1,$2,$3) RETURNING id", [g.data.email, g.data.name, phone]))!;
    await audit(u.id, "auth.guest_account", "user", u.id, null, await clientIp());
    return { id: u.id, name: g.data.name };
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "Please try again in a moment." };
    throw e;
  }
}

export async function submitRequest(_: unknown, fd: FormData): Promise<RequestState> {
  const signedIn = await getUser();
  const ip = await clientIp();
  // Guests get a tighter per-network limit than signed-in renters.
  if (!(await rateLimit(`request-ip:${ip}`, signedIn ? 10 : 5, 3600)).ok)
    return { error: "You've sent several requests recently. Please contact us if you need help." };
  const p = Schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Please check the form — number of guests and a phone number are required." };
  if (!fd.get("policies")) return { error: "Please confirm you've read the rental policies." };
  const d = p.data;
  let user: { id: string; name: string; phone?: string | null };
  if (signedIn) user = signedIn;
  else {
    const g = await guestAccount(fd, d.phone);
    if ("error" in g) return g;
    user = g;
  }
  if (!(await rateLimit(`request:${user.id}`, 5, 3600)).ok) return { error: "You've sent several requests recently. Please contact us if you need help." };
  let extras: { id: string; qty: number }[] = [];
  try { extras = d.extras ? z.array(z.object({ id: z.string().uuid(), qty: z.number().int().min(1).max(20) })).max(20).parse(JSON.parse(d.extras)) : []; } catch { extras = []; }
  if (signedIn && user.phone !== d.phone) await q("UPDATE users SET phone=$2 WHERE id=$1", [user.id, d.phone]);
  let bookingId: string;
  let sent: NonNullable<RequestState>["sent"] | undefined;
  try {
    const b = await createBookingRequest({ vehicleId: d.vehicleId, customerId: user.id, start: d.start, end: d.end, guests: d.guests, pets: (parseInt(d.pets ?? "0", 10) || 0) > 0, petCount: Math.max(0, Math.min(10, parseInt(d.pets ?? "0", 10) || 0)), extras, promoCode: null /* promo codes are switched off */, message: d.message, expectedTotalCents: d.expectedTotal });
    bookingId = b.id;
    const v = await getVehicle(d.vehicleId);
    await q("INSERT INTO analytics_events(name, path, visitor_hash, vehicle_id, booking_id, value_cents) VALUES ('request_submitted', $1, 'server', $2, $3, $4)", [`/book/${v?.slug}`, d.vehicleId, b.id, b.total_cents]);
    await notifyOwner({ subject: `New booking request ${b.ref}`, body: `${user.name}${!signedIn && String(fd.get("name") ?? "").trim() && String(fd.get("name")).trim() !== user.name ? ` (entered as “${String(fd.get("name")).trim().slice(0, 120)}”)` : ""}${signedIn ? "" : " (guest checkout, email not yet confirmed)"} requested the ${v?.name} for ${prettyDate(d.start)} → ${prettyDate(d.end)} (${usd(b.total_cents)}). ${d.guests} guests${(parseInt(d.pets ?? "0", 10) || 0) > 0 ? `, with ${parseInt(d.pets ?? "0", 10)} pet(s)` : ""}.${d.message ? `\n\n“${d.message.slice(0, 300)}”` : ""}`, url: `/admin/bookings/${b.id}`, bookingId: b.id, dedupeKey: `request:${b.id}` });
    const intro = b.status === "approved" ? `Your dates are approved! Please complete your reservation payment to confirm.` : `Thanks, ${user.name.split(" ")[0]}! Your dates (${prettyDate(d.start)} → ${prettyDate(d.end)}) are on hold while we review your request. We'll be in touch shortly.`;
    if (signedIn) {
      await notifyCustomer(user.id, { subject: `We received your request — ${b.ref}`, body: intro, url: `/account/bookings/${b.id}`, bookingId: b.id });
    } else {
      // Guest: the email doubles as their sign-in link (one use, expires), so only the inbox owner can open the trip.
      const link = await issueSignInLink(user.id, `/account/bookings/${b.id}`);
      await notifyCustomer(user.id, { subject: `We received your request — ${b.ref}`, body: `${intro}\n\nYour Freedom on Wheels account uses this email address (no password needed). Use the link below to see your trip, pay and sign your rental agreement. It works once and expires in ${SIGNIN_LINK_HOURS} hours; after that, use "Email me a link" on the sign-in page.`, url: link, bookingId: b.id });
      sent = { ref: b.ref, email: String(fd.get("email")).trim().toLowerCase(), approved: b.status === "approved" };
    }
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
  if (sent) return { sent };
  redirect(`/account/bookings/${bookingId}?requested=1`);
}
