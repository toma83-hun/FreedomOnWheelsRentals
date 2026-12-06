"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser, clientIp } from "@/lib/auth";
import { BookingError, createBookingRequest, getVehicle } from "@/lib/booking";
import { q } from "@/lib/db";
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

export async function submitRequest(_: unknown, fd: FormData): Promise<{ error?: string }> {
  const user = await requireUser();
  if (!(await rateLimit(`request:${user.id}`, 5, 3600)).ok || !(await rateLimit(`request-ip:${await clientIp()}`, 10, 3600)).ok)
    return { error: "You've sent several requests recently. Please contact us if you need help." };
  const p = Schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Please check the form — number of guests and a phone number are required." };
  if (!fd.get("policies")) return { error: "Please confirm you've read the rental policies." };
  const d = p.data;
  let extras: { id: string; qty: number }[] = [];
  try { extras = d.extras ? z.array(z.object({ id: z.string().uuid(), qty: z.number().int().min(1).max(20) })).max(20).parse(JSON.parse(d.extras)) : []; } catch { extras = []; }
  if (!user.phone || user.phone !== d.phone) await q("UPDATE users SET phone=$2 WHERE id=$1", [user.id, d.phone]);
  let bookingId: string;
  try {
    const b = await createBookingRequest({ vehicleId: d.vehicleId, customerId: user.id, start: d.start, end: d.end, guests: d.guests, pets: (parseInt(d.pets ?? "0", 10) || 0) > 0, petCount: Math.max(0, Math.min(10, parseInt(d.pets ?? "0", 10) || 0)), extras, promoCode: null /* promo codes are switched off */, message: d.message, expectedTotalCents: d.expectedTotal });
    bookingId = b.id;
    const v = await getVehicle(d.vehicleId);
    await q("INSERT INTO analytics_events(name, path, visitor_hash, vehicle_id, booking_id, value_cents) VALUES ('request_submitted', $1, 'server', $2, $3, $4)", [`/book/${v?.slug}`, d.vehicleId, b.id, b.total_cents]);
    await notifyOwner({ subject: `New booking request ${b.ref}`, body: `${user.name} requested the ${v?.name} for ${prettyDate(d.start)} → ${prettyDate(d.end)} (${usd(b.total_cents)}). ${d.guests} guests${(parseInt(d.pets ?? "0", 10) || 0) > 0 ? `, with ${parseInt(d.pets ?? "0", 10)} pet(s)` : ""}.${d.message ? `\n\n“${d.message.slice(0, 300)}”` : ""}`, url: `/admin/bookings/${b.id}`, bookingId: b.id, dedupeKey: `request:${b.id}` });
    await notifyCustomer(user.id, { subject: `We received your request — ${b.ref}`, body: b.status === "approved" ? `Your dates are approved! Please complete your reservation payment to confirm.` : `Thanks, ${user.name.split(" ")[0]}! Your dates (${prettyDate(d.start)} → ${prettyDate(d.end)}) are on hold while we review your request. We'll be in touch shortly.`, url: `/account/bookings/${b.id}`, bookingId: b.id });
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
  redirect(`/account/bookings/${bookingId}?requested=1`);
}
