import { adminOrNull } from "@/lib/auth";
import { q } from "@/lib/db";
import { isValidDate } from "@/lib/dates";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";
const cell = (v: unknown) => { const s = v == null ? "" : String(v); const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return `"${safe.replace(/"/g, '""')}"`; }; // CSV-injection safe

export async function GET(req: Request) {
  const admin = await adminOrNull();
  if (!admin) return new Response("Unauthorized", { status: 401 });
  const u = new URL(req.url);
  const from = u.searchParams.get("from") ?? "2000-01-01", to = u.searchParams.get("to") ?? "2100-01-01";
  if (!isValidDate(from) || !isValidDate(to)) return new Response("Bad dates", { status: 400 });
  const type = u.searchParams.get("type");
  let rows: Record<string, unknown>[];
  if (type === "payments") rows = await q("SELECT p.paid_at, b.ref, b.source, v.name vehicle, p.purpose, p.provider, p.status, p.amount_cents/100.0 amount, p.refunded_cents/100.0 refunded FROM payments p JOIN bookings b ON b.id=p.booking_id JOIN vehicles v ON v.id=b.vehicle_id WHERE p.paid_at >= $1 AND p.paid_at < $2 ORDER BY p.paid_at", [from, to]);
  else if (type === "bookings") rows = await q("SELECT b.ref, b.status, b.source, v.name vehicle, b.start_date, b.end_date, b.total_cents/100.0 total, u.name customer, b.created_at FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id LEFT JOIN users u ON u.id=b.customer_id WHERE b.start_date >= $1 AND b.start_date < $2 ORDER BY b.start_date", [from, to]);
  else return new Response("Unknown type", { status: 400 });
  await audit(admin.id, "export.csv", type, null, { from, to });
  const cols = rows[0] ? Object.keys(rows[0]) : [];
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="${type}-${from}-${to}.csv"`, "Cache-Control": "private, no-store" } });
}
