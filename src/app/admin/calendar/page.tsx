import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { addDays, todayLA } from "@/lib/dates";
import { occupancyBetween } from "@/lib/booking";
import { AdminPage } from "../_ui";
import { CalendarClient } from "./calendar-client";

export const metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ vehicle?: string; month?: string; view?: string; msg?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const vehicles = await q<{ id: string; name: string; is_active: boolean }>("SELECT id, name, is_active FROM vehicles ORDER BY sort_order");
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : todayLA().slice(0, 7);
  const from = `${month}-01`;
  const next = addDays(from, 32).slice(0, 7);
  const to = `${next}-01`;
  const prev = addDays(from, -1).slice(0, 7);
  const fleet = sp.view === "fleet";
  const vehicleId = vehicles.find((v) => v.id === sp.vehicle)?.id ?? vehicles[0]?.id;
  const rows = await occupancyBetween(fleet ? null : vehicleId ?? null, from, to);
  const people = rows.filter((r) => r.booking_id).length
    ? await q<{ id: string; name: string | null; ref: string; status: string }>("SELECT b.id, u.name, b.ref, b.status FROM bookings b LEFT JOIN users u ON u.id=b.customer_id WHERE b.id = ANY($1)", [rows.filter((r) => r.booking_id).map((r) => r.booking_id)])
    : [];
  const entries = rows.map((r) => {
    const p = people.find((x) => x.id === r.booking_id);
    return { ...r, title: p ? `${p.name ?? "Guest"} · ${p.ref}` : r.label ?? r.kind, status: p?.status ?? null };
  });
  const base = (extra: Record<string, string>) => `/admin/calendar?${new URLSearchParams({ vehicle: vehicleId ?? "", month, ...(fleet ? { view: "fleet" } : {}), ...extra })}`;
  return (
    <AdminPage title="Calendar" sp={sp} actions={<Link className="btn btn-ghost" href={fleet ? base({ view: "" }) : base({ view: "fleet" })}>{fleet ? "Single RV" : "Whole fleet"}</Link>}>
      {!fleet && (
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1">{vehicles.map((v) => <Link key={v.id} href={`/admin/calendar?vehicle=${v.id}&month=${month}`} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${v.id === vehicleId ? "bg-forest-800 text-white" : "bg-white ring-1 ring-sand-200"}`}>{v.name}{!v.is_active && " (inactive)"}</Link>)}</div>
      )}
      <div className="mb-3 flex items-center justify-between">
        <Link className="btn btn-ghost !min-h-10 !px-4" href={base({ month: prev })} aria-label="Previous month">‹</Link>
        <p className="font-display text-xl font-semibold text-forest-900">{new Date(`${from}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</p>
        <Link className="btn btn-ghost !min-h-10 !px-4" href={base({ month: next })} aria-label="Next month">›</Link>
      </div>
      <CalendarClient month={month} from={from} to={to} today={todayLA()} fleet={fleet} vehicles={vehicles} vehicleId={vehicleId ?? ""} entries={entries} />
    </AdminPage>
  );
}
