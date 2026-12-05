import "server-only";
import { listActiveVehicles } from "./booking";

/** Where "Check availability" goes: straight to the RV's calendar while only one RV is published, else the fleet. */
export async function availabilityHref(): Promise<string> {
  const vs = await listActiveVehicles();
  return vs.length === 1 ? `/rvs/${vs[0].slug}#availability` : "/rvs";
}
