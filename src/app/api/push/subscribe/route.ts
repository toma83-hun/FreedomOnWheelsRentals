import { z } from "zod";
import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import { q } from "@/lib/db";
import { json, sameOrigin } from "@/lib/http";

const Sub = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) });

export async function POST(req: Request) {
  if (!(await sameOrigin())) return json({ error: "Forbidden" }, 403);
  const s = await getSession();
  if (!s) return json({ error: "Unauthorized" }, 401);
  const p = Sub.safeParse(await req.json().catch(() => null));
  if (!p.success) return json({ error: "Invalid" }, 400);
  const ua = (await headers()).get("user-agent")?.slice(0, 200) ?? null;
  await q(`INSERT INTO push_subscriptions(user_id, endpoint, p256dh, auth, user_agent) VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (endpoint) DO UPDATE SET user_id=EXCLUDED.user_id, p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth`, [s.user.id, p.data.endpoint, p.data.keys.p256dh, p.data.keys.auth, ua]);
  return json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!(await sameOrigin())) return json({ error: "Forbidden" }, 403);
  const s = await getSession();
  if (!s) return json({ error: "Unauthorized" }, 401);
  const body = await req.json().catch(() => ({}));
  await q("DELETE FROM push_subscriptions WHERE user_id=$1 AND endpoint=$2", [s.user.id, String(body.endpoint ?? "")]);
  return json({ ok: true });
}
