import { z } from "zod";
import { buildQuote, getVehicleBySlug, liveBookingBlockers } from "@/lib/booking";
import { getUser } from "@/lib/auth";
import { json, limited } from "@/lib/http";

export const dynamic = "force-dynamic";

const Body = z.object({
  vehicle: z.string().max(100),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  pets: z.union([z.boolean(), z.number().int().min(0).max(10)]).optional(),
  delivery: z.boolean().optional(),
  deliveryMiles: z.number().int().min(0).max(500).optional(),
  extras: z.array(z.object({ id: z.string().uuid(), qty: z.number().int().min(1).max(20) })).max(20).optional(),
  promoCode: z.string().max(40).optional().nullable(),
});

export async function POST(req: Request) {
  const rl = await limited("quote", 60, 60);
  if (rl) return rl;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid request" }, 400);
  const v = await getVehicleBySlug(parsed.data.vehicle);
  if (!v || !v.is_active) return json({ error: "Not found" }, 404);
  // Live site: no prices are published until the owner has confirmed pricing, policies and the agreement.
  if ((await liveBookingBlockers(v)).length) return json({ quote: null, closed: true });
  const user = await getUser();
  const pets = parsed.data.pets;
  const quote = await buildQuote(v, { ...parsed.data, pets: !!pets, petCount: typeof pets === "number" ? pets : pets ? 1 : 0, promoCode: null }, user?.id); // promo codes are switched off
  return json({ quote });
}
