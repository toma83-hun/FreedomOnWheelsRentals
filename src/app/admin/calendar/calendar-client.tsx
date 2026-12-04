"use client";
import { fmtDay } from "@/lib/dates";
import { useMemo, useState } from "react";
import Link from "next/link";
import { block, unblock } from "./actions";

type Entry = { id: string; vehicle_id: string; start: string; end: string; kind: string; booking_id: string | null; title: string; status: string | null; expires_at: string | null };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const add = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const COLORS: Record<string, string> = { confirmed: "bg-emerald-600 text-white", hold: "bg-amber-400 text-amber-950", blocked: "bg-zinc-500 text-white", maintenance: "bg-violet-500 text-white", external: "bg-sky-600 text-white" };
const LABEL: Record<string, string> = { confirmed: "Confirmed", hold: "Pending", blocked: "Blocked", maintenance: "Maintenance", external: "External" };
const short = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function CalendarClient({ month, from, to, today, fleet, vehicles, vehicleId, entries }: { month: string; from: string; to: string; today: string; fleet: boolean; vehicles: { id: string; name: string }[]; vehicleId: string; entries: Entry[] }) {
  const [sel, setSel] = useState<{ a: string; b: string | null } | null>(null);
  const days = useMemo(() => { const out: string[] = []; for (let d = from; d < to; d = add(d, 1)) out.push(d); return out; }, [from, to]);
  const at = (d: string, vid = vehicleId) => entries.find((e) => e.vehicle_id === vid && d >= e.start && d < e.end);
  const tap = (d: string) => { if (!sel || sel.b || d < sel.a) setSel({ a: d, b: null }); else setSel({ a: sel.a, b: d }); };
  const selEnd = sel ? (sel.b ? add(sel.b, 1) : add(sel.a, 1)) : null; // inclusive tap → exclusive end
  const inSel = (d: string) => sel && d >= sel.a && d < (selEnd as string);

  const legend = <div className="mt-3 flex flex-wrap gap-3 text-xs">{Object.entries(LABEL).map(([k, l]) => <span key={k} className="flex items-center gap-1"><span className={`h-3 w-3 rounded ${COLORS[k]}`} />{l}</span>)}</div>;

  if (fleet) {
    return (
      <div>
        <div className="card overflow-x-auto p-3">
          <table className="border-separate border-spacing-0.5 text-xs">
            <thead><tr><th className="sticky left-0 z-10 bg-white pr-2 text-left">RV</th>{days.map((d) => <th key={d} className={`w-7 text-center font-medium ${d === today ? "text-sunset-700" : "text-muted"}`}>{Number(d.slice(8))}</th>)}</tr></thead>
            <tbody>{vehicles.map((v) => (
              <tr key={v.id}><th className="sticky left-0 z-10 whitespace-nowrap bg-white pr-2 text-left font-medium"><Link href={`/admin/calendar?vehicle=${v.id}&month=${month}`} className="underline">{v.name}</Link></th>
                {days.map((d) => { const e = at(d, v.id); return <td key={d} title={e ? `${LABEL[e.kind]}: ${e.title}` : "Available"} className={`h-8 w-7 rounded ${e ? COLORS[e.kind] : "bg-sand-100"}`}>{e?.booking_id && e.start === d ? <Link href={`/admin/bookings/${e.booking_id}`} className="block h-full w-full" aria-label={e.title} /> : null}</td>; })}
              </tr>))}</tbody>
          </table>
        </div>
        {legend}
      </div>
    );
  }

  const first = new Date(`${from}T00:00:00Z`).getUTCDay();
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div>
        <div className="card p-3 sm:p-4">
          <div className="grid grid-cols-7 gap-1 text-center text-[0.7rem] font-semibold uppercase text-muted">{["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i}>{d}</div>)}</div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {Array.from({ length: first }).map((_, i) => <div key={`e${i}`} />)}
            {days.map((d) => {
              const e = at(d);
              return (
                <button key={d} type="button" onClick={() => (e ? setSel(null) : tap(d))} aria-label={`${short(d)}${e ? `, ${LABEL[e.kind]}: ${e.title}` : ", available"}`}
                  className={`relative flex h-14 flex-col items-start rounded-lg p-1 text-left text-xs sm:h-20 ${e ? COLORS[e.kind] : inSel(d) ? "bg-forest-800 text-white" : "bg-sand-50 ring-1 ring-sand-200 hover:bg-sand-100"} ${d === today ? "outline outline-2 outline-sunset-500" : ""}`}>
                  <span className="font-semibold">{Number(d.slice(8))}</span>
                  {e && e.start === d && <span className="mt-auto line-clamp-2 hidden text-[0.65rem] leading-tight sm:block">{e.title}</span>}
                </button>
              );
            })}
          </div>
          {legend}
        </div>
        <p className="mt-2 text-xs text-muted">Tap a start day, then an end day, to block dates. Tap a colored day to see details.</p>
      </div>
      <div className="space-y-4">
        {sel && (
          <form action={block} className="card space-y-3 border-2 border-forest-800 p-4">
            <input type="hidden" name="vehicleId" value={vehicleId} /><input type="hidden" name="month" value={month} />
            <input type="hidden" name="start" value={sel.a} /><input type="hidden" name="end" value={selEnd ?? ""} />
            <p className="font-semibold text-forest-900">{short(sel.a)}{sel.b && sel.b !== sel.a ? ` → ${short(sel.b)}` : ""} <span className="font-normal text-muted">({sel.b ? "nights selected" : "tap an end day or block this night"})</span></p>
            <div className="grid grid-cols-3 gap-2">
              {[["blocked", "Block"], ["maintenance", "Maintenance"], ["external", "External"]].map(([k, l], i) => (
                <label key={k} className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-sand-200 p-2 text-xs has-[:checked]:border-forest-800 has-[:checked]:bg-forest-100"><input type="radio" name="kind" value={k} defaultChecked={i === 0} className="sr-only" /><span className={`h-3 w-3 rounded ${COLORS[k]}`} />{l}</label>
              ))}
            </div>
            <input className="input" name="label" placeholder="Note (e.g. 'Family trip', 'Oil change')" aria-label="Note" />
            <div className="flex gap-2"><button className="btn btn-dark flex-1">Save block</button><button type="button" className="btn btn-ghost" onClick={() => setSel(null)}>Cancel</button></div>
            <Link className="block text-center text-xs text-forest-800 underline" href={`/admin/bookings/new?vehicle=${vehicleId}&start=${sel.a}&end=${selEnd}`}>Or create a full manual booking for these dates →</Link>
          </form>
        )}
        <div className="card p-4">
          <h2 className="font-semibold text-forest-900">This month</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {entries.filter((e) => e.vehicle_id === vehicleId).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 rounded-lg bg-sand-50 p-2">
                <span className="min-w-0"><span className={`mr-2 inline-block h-2.5 w-2.5 rounded ${COLORS[e.kind]}`} />{e.booking_id ? <Link className="underline" href={`/admin/bookings/${e.booking_id}`}>{e.title}</Link> : e.title}
                  <span className="block text-xs text-muted">{short(e.start)} → {short(e.end)} · {LABEL[e.kind]}{e.kind === "hold" && e.expires_at ? ` · hold until ${fmtDay(e.expires_at)}` : ""}</span></span>
                {!e.booking_id && <form action={unblock}><input type="hidden" name="blockId" value={e.id} /><input type="hidden" name="vehicleSel" value={vehicleId} /><input type="hidden" name="month" value={month} /><button className="text-xs font-medium text-red-700 underline">Remove</button></form>}
              </li>
            ))}
            {entries.filter((e) => e.vehicle_id === vehicleId).length === 0 && <li className="text-muted">Nothing booked or blocked.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
