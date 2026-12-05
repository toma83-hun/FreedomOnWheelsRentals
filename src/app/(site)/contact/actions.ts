"use server";
import { z } from "zod";
import { isUniqueViolation, one } from "@/lib/db";
import { notifyOwner } from "@/lib/notify";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp, getUser } from "@/lib/auth";
import { isValidDate, prettyDateSafe } from "@/lib/inquiry-format";

const optDate = z.string().trim().optional().transform((v) => (v && isValidDate(v) ? v : null));
const Schema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(40).optional(),
  message: z.string().trim().max(4000).optional(),
  rv: z.string().trim().max(100).optional(),
  start: optDate,
  end: optDate,
  flexible: z.string().optional(),
  token: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/).optional(),
});

export type InquiryState = { ok: boolean; error?: string; duplicate?: boolean } | null;

/**
 * Contact / "ask about your dates". Saves an inquiry for the owner and emails the business inbox.
 * It never creates a booking or a hold. The inquiry is saved first; an email failure doesn't lose it (the owner
 * dashboard shows undelivered emails).
 */
export async function sendInquiry(_: unknown, fd: FormData): Promise<InquiryState> {
  if (fd.get("website")) return { ok: true }; // honeypot: pretend success to bots
  const ip = await clientIp();
  if (!(await rateLimit(`inquiry:${ip}`, 5, 3600)).ok) return { ok: false, error: "You've sent several messages in the last hour. Please try again later, or email us directly." };
  const p = Schema.safeParse(Object.fromEntries(fd));
  if (!p.success) {
    const f = p.error.issues[0]?.path[0];
    return { ok: false, error: f === "email" ? "Please enter a valid email address so we can reply." : f === "name" ? "Please enter your name." : "Please check the form and try again." };
  }
  const d = p.data;
  const flexible = d.flexible === "on" || (!d.start && !d.end);
  if (d.start && d.end && d.end <= d.start) return { ok: false, error: "The return date must be after the pickup date." };
  if (!d.message && !d.start) return { ok: false, error: "Please choose your dates or tell us a little about your trip." };
  const user = await getUser();
  const v = d.rv ? await one<{ id: string; name: string; year: number | null }>("SELECT id, name, year FROM vehicles WHERE slug=$1 AND is_active", [d.rv]) : null;
  let id: string;
  try {
    const r = await one<{ id: string }>(
      `INSERT INTO inquiries(name, email, phone, message, user_id, vehicle_id, start_date, end_date, flexible_dates, submission_token)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [d.name, d.email, d.phone || null, d.message ?? "", user?.id ?? null, v?.id ?? null, d.start, d.end, flexible, d.token ?? null]);
    id = r!.id;
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: true, duplicate: true }; // same form submitted twice
    console.error("inquiry insert failed", e);
    return { ok: false, error: "Sorry, we couldn't send your message just now. Please try again in a minute, or email us directly." };
  }
  const dates = d.start ? `${prettyDateSafe(d.start)} → ${d.end ? prettyDateSafe(d.end) : "?"}${flexible ? " (flexible)" : ""}` : "Flexible / not chosen";
  await notifyOwner({
    subject: `New inquiry from ${d.name}${v ? ` · ${v.year ?? ""} ${v.name}`.replace("  ", " ") : ""}`,
    body: `RV: ${v ? `${v.year ?? ""} ${v.name}`.trim() : "Not specified"}\nDates: ${dates}\nReply to: ${d.email}${d.phone ? ` · ${d.phone}` : ""}\n\n${(d.message ?? "").slice(0, 1500)}\n\nThis is an inquiry only: no dates are reserved and nothing was charged.`,
    url: "/admin/inquiries", dedupeKey: `inquiry:${id}`,
  });
  return { ok: true };
}
