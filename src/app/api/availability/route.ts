import { addDays, isValidDate, todayLA } from "@/lib/dates";
import { publicAvailability } from "@/lib/booking";
import { json, limited } from "@/lib/http";
import { one } from "@/lib/db";

// Always live — never cached by CDN or service worker.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const rl = await limited("avail", 120, 60);
  if (rl) return rl;
  const u = new URL(req.url);
  const vehicle = u.searchParams.get("vehicle") ?? "";
  const from = u.searchParams.get("from") ?? todayLA();
  const to = u.searchParams.get("to") ?? addDays(from, 120);
  if (!isValidDate(from) || !isValidDate(to) || to <= from || to > addDays(from, 400)) return json({ error: "Invalid range" }, 400);
  const v = await one<{ id: string }>("SELECT id FROM vehicles WHERE (slug=$1 OR id::text=$1) AND is_active", [vehicle]);
  if (!v) return json({ error: "Not found" }, 404);
  return json(await publicAvailability(v.id, from, to));
}
