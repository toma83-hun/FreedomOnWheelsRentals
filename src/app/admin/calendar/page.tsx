import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { addDays, todayLA } from "@/lib/dates";
import { getVehicle, loadPricingData, occupancyBetween } from "@/lib/booking";
import { priceNight } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { AdminPage } from "../_ui";
import { CalendarClient } from "./calendar-client";
import { saveDefaultRates } from "./actions";

export const metadata = { title: "Calendar & prices" };

type Change = { date: string; from: number; to: number };
const usd = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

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

  // Nightly prices for the month (single-RV view): exactly what a new quote would charge for each night.
  const v = !fleet && vehicleId ? await getVehicle(vehicleId) : null;
  let prices: { date: string; cents: number; defaultCents: number; override: boolean; rule: string | null }[] = [];
  let history: { at: string; who: string | null; action: string; changes: Change[]; details: Record<string, unknown> }[] = [];
  const settings = await getSettings();
  if (v) {
    const data = await loadPricingData(v.id);
    const ov = new Map(data.overrides.map((o) => [o.night, o.price_cents]));
    for (let d = from; d < to; d = addDays(d, 1)) { const n = priceNight(d, v, data.rules, ov); prices.push({ date: d, cents: n.cents, defaultCents: n.defaultCents, override: n.override, rule: n.rule }); }
    history = (await q<{ created_at: string; name: string | null; action: string; details: Record<string, unknown> | null }>(
      `SELECT a.created_at, u.name, a.action, a.details FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id
        WHERE a.entity='vehicle' AND a.entity_id=$1 AND a.action LIKE 'pricing.%' ORDER BY a.created_at DESC LIMIT 15`, [v.id]))
      .map((h) => ({ at: h.created_at, who: h.name, action: h.action, changes: (h.details?.changes as Change[]) ?? [], details: h.details ?? {} }));
  } else prices = [];

  const base = (extra: Record<string, string>) => `/admin/calendar?${new URLSearchParams({ vehicle: vehicleId ?? "", month, ...(fleet ? { view: "fleet" } : {}), ...extra })}`;
  const describe = (h: (typeof history)[number]) => {
    const n = h.changes.length, d = h.details;
    const span = n ? `${h.changes[0].date}${n > 1 ? ` → ${h.changes[n - 1].date}` : ""} (${n} night${n > 1 ? "s" : ""})` : "";
    if (h.action === "pricing.calendar_set") return `Set ${span} to ${usd(h.changes[0]?.to ?? 0)}`;
    if (h.action === "pricing.calendar_adjust") return `${d.direction === "down" ? "Lowered" : "Raised"} ${span} by ${d.unit === "pct" ? `${d.amount}%` : `$${d.amount}`}`;
    if (h.action === "pricing.calendar_reset") return `Reset ${span} to standard pricing`;
    if (h.action === "pricing.default_rates") { const t = d.to as { base_nightly_cents: number; weekend_nightly_cents: number | null }; return `Standard rates: weekdays ${usd(t.base_nightly_cents)}, Fri/Sat ${t.weekend_nightly_cents ? usd(t.weekend_nightly_cents) : "same"}`; }
    return h.action;
  };
  return (
    <AdminPage title="Calendar & prices" sp={sp} actions={<Link className="btn btn-ghost" href={fleet ? base({ view: "" }) : base({ view: "fleet" })}>{fleet ? "Single RV" : "Whole fleet"}</Link>}>
      {!fleet && (
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1">{vehicles.map((x) => <Link key={x.id} href={`/admin/calendar?vehicle=${x.id}&month=${month}`} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${x.id === vehicleId ? "bg-forest-800 text-white" : "bg-white ring-1 ring-sand-200"}`}>{x.name}{!x.is_active && " (hidden)"}</Link>)}</div>
      )}
      <div className="mb-3 flex items-center justify-between">
        <Link className="btn btn-ghost !min-h-10 !px-4" href={base({ month: prev })} aria-label="Previous month">‹</Link>
        <p className="font-display text-xl font-semibold text-forest-900">{new Date(`${from}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</p>
        <Link className="btn btn-ghost !min-h-10 !px-4" href={base({ month: next })} aria-label="Next month">›</Link>
      </div>
      <CalendarClient month={month} from={from} to={to} today={todayLA()} fleet={fleet} vehicles={vehicles} vehicleId={vehicleId ?? ""} entries={entries} prices={prices} />
      {v && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <form action={saveDefaultRates} className="card space-y-3 p-4">
            <input type="hidden" name="vehicleId" value={v.id} /><input type="hidden" name="month" value={month} />
            <h2 className="font-semibold text-forest-900">Standard rates for {v.name}</h2>
            <p className="text-xs text-muted">Used on every night without a custom price, seasonal, holiday or event rate. Seasons, holidays and events are set under <Link className="underline" href="/admin/pricing">Pricing</Link>{settings.pricing.lastMinuteBps ? `; last-minute discount: ${settings.pricing.lastMinuteBps / 100}% within ${settings.pricing.lastMinuteDays} days` : "; a last-minute discount can be turned on there too"}.</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="label">Sun–Thu night ($)</span><input className="input" name="base_nightly" type="number" step="0.01" min="1" inputMode="decimal" defaultValue={(v.base_nightly_cents / 100).toFixed(2)} required /></label>
              <label className="block"><span className="label">Fri & Sat night ($)</span><input className="input" name="weekend_nightly" type="number" step="0.01" min="1" inputMode="decimal" placeholder="Same" defaultValue={v.weekend_nightly_cents != null ? (v.weekend_nightly_cents / 100).toFixed(2) : ""} /></label>
            </div>
            <button className="btn btn-dark w-full sm:w-auto">Save standard rates</button>
            {!settings.site.pricingConfirmed && <p className="text-xs text-amber-800">Pricing is still marked unconfirmed, so the public site shows prices as a preview. Confirm it under Pricing when ready.</p>}
          </form>
          <div className="card p-4">
            <h2 className="font-semibold text-forest-900">Price change history</h2>
            {history.length ? (
              <ul className="mt-2 divide-y divide-sand-100 text-sm" data-testid="price-history">{history.map((h, i) => (
                <li key={i} className="py-2"><p>{describe(h)}</p><p className="text-xs text-muted">{new Date(h.at).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" })} · {h.who ?? "Owner"}</p></li>))}</ul>
            ) : <p className="mt-2 text-sm text-muted">No price changes yet.</p>}
          </div>
        </div>
      )}
    </AdminPage>
  );
}
