"use server";
import { z } from "zod";
import { q } from "@/lib/db";
import { notifyOwner } from "@/lib/notify";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp, getUser } from "@/lib/auth";

const Schema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(40).optional(),
  message: z.string().trim().min(10).max(4000),
});

export async function sendInquiry(_: unknown, fd: FormData): Promise<{ ok: boolean; error?: string }> {
  if (fd.get("website")) return { ok: true }; // honeypot
  const ip = await clientIp();
  if (!(await rateLimit(`inquiry:${ip}`, 5, 3600)).ok) return { ok: false, error: "Too many messages. Please try again later." };
  const p = Schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { ok: false, error: "Please fill in your name, a valid email and a message of at least 10 characters." };
  const user = await getUser();
  const r = await q<{ id: string }>("INSERT INTO inquiries(name, email, phone, message, user_id) VALUES ($1,$2,$3,$4,$5) RETURNING id", [p.data.name, p.data.email, p.data.phone || null, p.data.message, user?.id ?? null]);
  await notifyOwner({ subject: `New inquiry from ${p.data.name}`, body: `${p.data.message.slice(0, 500)}\n\nReply to: ${p.data.email}${p.data.phone ? ` · ${p.data.phone}` : ""}`, url: "/admin/inquiries", dedupeKey: `inquiry:${r[0].id}` });
  return { ok: true };
}
