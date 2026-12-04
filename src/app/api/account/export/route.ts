import { getSession } from "@/lib/auth";
import { exportUserData } from "@/lib/privacy";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSession();
  if (!s) return new Response("Unauthorized", { status: 401 });
  await audit(s.user.id, "user.export", "user", s.user.id);
  return new Response(JSON.stringify(await exportUserData(s.user.id), null, 2), { headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="freedomonwheels-my-data.json"', "Cache-Control": "private, no-store" } });
}
