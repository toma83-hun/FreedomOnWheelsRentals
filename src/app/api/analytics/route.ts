import { headers } from "next/headers";
import { z } from "zod";
import { track } from "@/lib/analytics";
import { ipFromHeaders, limited } from "@/lib/http";
import { publicHost } from "@/lib/client-ip";
import { one } from "@/lib/db";

const Body = z.object({ name: z.enum(["pageview", "quote_started", "request_started"]), path: z.string().max(300), referrer: z.string().max(500).nullable().optional(), utm: z.string().max(60).nullable().optional() });

export async function POST(req: Request) {
  if (await limited("analytics", 120, 60)) return new Response(null, { status: 204 });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success || p.data.path.startsWith("/admin")) return new Response(null, { status: 204 });
  const h = await headers();
  const m = p.data.path.match(/^\/rvs\/([a-z0-9-]+)/);
  const vehicleId = m ? (await one<{ id: string }>("SELECT id FROM vehicles WHERE slug=$1", [m[1]]))?.id : null;
  const base = { path: p.data.path, ip: await ipFromHeaders(), ua: h.get("user-agent") ?? "", referrer: p.data.referrer, utm: p.data.utm, ownHost: publicHost(h), vehicleId };
  await track({ ...base, name: p.data.name });
  if (vehicleId && p.data.name === "pageview") await track({ ...base, name: "rv_view" });
  return new Response(null, { status: 204 });
}
