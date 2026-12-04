import { getSession, adminOrNull } from "@/lib/auth";
import { one } from "@/lib/db";
import { agreementPdf, type Agreement } from "@/lib/agreements";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const s = await getSession();
  if (!s) return new Response("Unauthorized", { status: 401 });
  const a = await one<Agreement & { customer_id: string; ref: string }>("SELECT a.*, b.customer_id, b.ref FROM agreements a JOIN bookings b ON b.id=a.booking_id WHERE a.id=$1", [id]);
  if (!a || (a.customer_id !== s.user.id && !(await adminOrNull()))) return new Response("Not found", { status: 404 });
  const pdf = await agreementPdf(a);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="FreedomOnWheels-Agreement-${a.ref}.pdf"`, "Cache-Control": "private, no-store" } });
}
