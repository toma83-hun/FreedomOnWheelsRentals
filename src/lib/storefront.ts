import "server-only";
import { listActiveVehicles } from "./booking";

/** Where "Check availability" goes: straight to the RV's calendar while only one RV is published, else the fleet. */
export async function availabilityHref(): Promise<string> {
  const vs = await listActiveVehicles();
  return vs.length === 1 ? `/rvs/${vs[0].slug}#availability` : "/rvs";
}

/**
 * First pickup date (from the earliest bookable day) with at least the RV's minimum nights free, looking up to a year ahead.
 * Computed live from the same occupancy table that enforces no double-booking. null = nothing free in that window.
 */
export async function nextAvailable(v: { id: string; min_nights: number }, minLeadDays: number): Promise<string | null> {
  const { occupancyBetween } = await import("./booking");
  const { addDays, todayLA } = await import("./dates");
  const from = addDays(todayLA(), Math.max(0, minLeadDays)), to = addDays(from, 366);
  const rows = await occupancyBetween(v.id, from, to);
  const busy = (d: string) => rows.some((r) => d >= r.start && d < r.end);
  const need = Math.max(1, v.min_nights);
  for (let d = from; d < to; d = addDays(d, 1)) {
    let ok = true;
    for (let i = 0; i < need && ok; i++) if (busy(addDays(d, i))) ok = false;
    if (ok) return d;
  }
  return null;
}
