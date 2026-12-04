import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { prettyDate } from "@/lib/dates";
import { usd } from "@/lib/money";
import { StatusBadge } from "@/components/ui";
import { AdminPage } from "../_ui";

export const metadata = { title: "Bookings" };
const FILTERS = [["active", "Active"], ["requested", "Requests"], ["confirmed", "Confirmed"], ["completed", "Completed"], ["closed", "Cancelled/declined"], ["all", "All"]];

export default async function Bookings({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; msg?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const f = sp.status ?? "active";
  const statuses: Record<string, string[]> = { active: ["requested", "approved", "confirmed", "in_progress"], requested: ["requested", "approved"], confirmed: ["confirmed", "in_progress"], completed: ["completed"], closed: ["cancelled", "declined", "expired"] };
  const rows = await q<{ id: string; ref: string; status: string; source: string; start_date: string; end_date: string; total_cents: number; name: string | null; vname: string }>(
    `SELECT b.id, b.ref, b.status, b.source, b.start_date, b.end_date, b.total_cents, u.name, v.name vname FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id LEFT JOIN users u ON u.id=b.customer_id
      WHERE ($1::text[] IS NULL OR b.status = ANY($1)) AND ($2::text = '' OR b.ref ILIKE '%'||$2||'%' OR u.name ILIKE '%'||$2||'%' OR u.email ILIKE '%'||$2||'%')
      ORDER BY CASE WHEN b.status IN ('requested','approved') THEN 0 ELSE 1 END, b.start_date ${f === "completed" || f === "closed" || f === "all" ? "DESC" : "ASC"} LIMIT 300`,
    [statuses[f] ?? null, (sp.q ?? "").slice(0, 80)]);
  return (
    <AdminPage title="Bookings" sp={sp} actions={<Link href="/admin/bookings/new" className="btn btn-primary">+ Manual booking</Link>}>
      <div className="flex gap-2 overflow-x-auto pb-2">{FILTERS.map(([k, l]) => <Link key={k} href={`/admin/bookings?status=${k}`} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${f === k ? "bg-forest-800 text-white" : "bg-white text-forest-900 ring-1 ring-sand-200"}`}>{l}</Link>)}</div>
      <form className="mt-3"><input type="hidden" name="status" value={f} /><input className="input" name="q" defaultValue={sp.q} placeholder="Search by name, email or reference" aria-label="Search bookings" /></form>
      <ul className="mt-4 space-y-2">
        {rows.map((r) => (
          <li key={r.id}><Link href={`/admin/bookings/${r.id}`} className="card flex flex-wrap items-center justify-between gap-2 p-4 hover:shadow-lg">
            <div><p className="font-semibold text-forest-900">{r.name ?? "(no customer)"} · {r.vname}</p><p className="text-sm text-muted">{prettyDate(r.start_date)} → {prettyDate(r.end_date)} · {r.ref} · {r.source}</p></div>
            <div className="flex items-center gap-3"><StatusBadge status={r.status} /><span className="tabular-nums font-medium">{usd(r.total_cents)}</span></div>
          </Link></li>
        ))}
        {rows.length === 0 && <li className="text-sm text-muted">No bookings found.</li>}
      </ul>
    </AdminPage>
  );
}
