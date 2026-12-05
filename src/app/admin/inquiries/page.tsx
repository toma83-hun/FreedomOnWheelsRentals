import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { StatusBadge } from "@/components/ui";
import { AdminPage } from "../_ui";
import { inquiryStatus } from "../customers/actions";
import { prettyDateSafe } from "@/lib/inquiry-format";

export const metadata = { title: "Inquiries" };

export default async function Inquiries({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const rows = await q<{ id: string; name: string; email: string; phone: string | null; message: string; status: string; created_at: string; start_date: string | null; end_date: string | null; flexible_dates: boolean; vname: string | null }>(
    "SELECT i.*, to_char(i.start_date,'YYYY-MM-DD') start_date, to_char(i.end_date,'YYYY-MM-DD') end_date, trim(coalesce(v.year::text,'') || ' ' || v.name) vname FROM inquiries i LEFT JOIN vehicles v ON v.id=i.vehicle_id ORDER BY (i.status='new') DESC, i.created_at DESC LIMIT 200");
  return (
    <AdminPage title="Inquiries" sp={sp}>
      <ul className="space-y-3">{rows.map((r) => (
        <li key={r.id} className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{r.name} <span className="font-normal text-muted">· {new Date(r.created_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles" })}</span></p><StatusBadge status={r.status} /></div>
          <p className="mt-1 text-sm text-forest-900" data-testid="inquiry-details">{r.vname ?? "No RV chosen"} · {r.start_date ? `${prettyDateSafe(r.start_date)} → ${r.end_date ? prettyDateSafe(r.end_date) : "?"}` : "No dates"}{r.flexible_dates ? " · flexible" : ""} · {r.email}{r.phone ? ` · ${r.phone}` : ""}</p>
          {r.message && <p className="mt-2 whitespace-pre-wrap text-sm">{r.message}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <a className="btn btn-dark !min-h-9 !py-1.5" href={`mailto:${r.email}?subject=${encodeURIComponent("Re: your FreedomOnWheels inquiry")}`}>Reply by email</a>
            {r.phone && <a className="btn btn-ghost !min-h-9 !py-1.5" href={`tel:${r.phone}`}>Call {r.phone}</a>}
            {["replied", "closed"].filter((s) => s !== r.status).map((s) => <form key={s} action={inquiryStatus}><input type="hidden" name="inquiryId" value={r.id} /><input type="hidden" name="status" value={s} /><button className="text-xs underline">Mark {s}</button></form>)}
          </div>
        </li>))}{rows.length === 0 && <li className="text-sm text-muted">No inquiries yet.</li>}</ul>
    </AdminPage>
  );
}
