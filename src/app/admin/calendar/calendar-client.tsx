"use client";
import { fmtDay } from "@/lib/dates";
import { useMemo, useState } from "react";
import Link from "next/link";
import { block, setPrices, unblock } from "./actions";

type Entry = { id: string; vehicle_id: string; start: string; end: string; kind: string; booking_id: string | null; title: string; status: string | null; expires_at: string | null };
type Price = { date: string; cents: number; defaultCents: number; override: boolean; rule: string | null };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const add = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const COLORS: Record<string, string> = { confirmed: "bg-emerald-600 text-white", hold: "bg-amber-400 text-amber-950", blocked: "bg-zinc-500 text-white", maintenance: "bg-violet-500 text-white", external: "bg-sky-600 text-white" };
const LABEL: Record<string, string> = { confirmed: "Reserved", hold: "Request pending", blocked: "Blocked", maintenance: "Maintenance", external: "Booked elsewhere" };
const short = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const money = (c: number) => `$${Math.round(c / 100).toLocaleString("en-US")}`;
const exact = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;

export function CalendarClient({ month, from, to, today, fleet, vehicles, vehicleId, entries, prices }: { month: string; from: string; to: string; today: string; fleet: boolean; vehicles: { id: string; name: string }[]; vehicleId: string; entries: Entry[]; prices: Price[] }) {
  const [sel, setSel] = useState<string[]>([]);
  const [range, setRange] = useState(false);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [tab, setTab] = useState<"price" | "adjust" | "block">("price");
  // Phones: the action panel starts as a slim bar so it never covers the nights still to be tapped.
  const [open, setOpen] = useState(false);
  const days = useMemo(() => { const out: string[] = []; for (let d = from; d < to; d = add(d, 1)) out.push(d); return out; }, [from, to]);
  const priceOf = useMemo(() => new Map(prices.map((p) => [p.date, p])), [prices]);
  const at = (d: string, vid = vehicleId) => entries.find((e) => e.vehicle_id === vid && d >= e.start && d < e.end);
  // Guests' nights (reserved or pending) keep their quoted price, so they are not selectable for repricing.
  const selectable = (d: string) => { const e = at(d); return d >= today && !(e && (e.booking_id || e.kind === "hold")); };
  const isSel = (d: string) => sel.includes(d);

  function tap(d: string) {
    if (!selectable(d)) return;
    if (range) {
      if (!anchor) { setAnchor(d); setSel((s) => (s.includes(d) ? s : [...s, d].sort())); return; }
      const [a, b] = anchor <= d ? [anchor, d] : [d, anchor];
      const span: string[] = []; for (let x = a; x <= b; x = add(x, 1)) if (selectable(x)) span.push(x);
      setSel((s) => [...new Set([...s, ...span])].sort()); setAnchor(null); return;
    }
    setSel((s) => (s.includes(d) ? s.filter((x) => x !== d) : [...s, d].sort()));
  }
  const pick = (f: (d: string) => boolean) => setSel(days.filter((d) => selectable(d) && f(d)));
  const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
  const selPrices = sel.map((d) => priceOf.get(d)?.cents ?? 0);
  const anyCustom = sel.some((d) => priceOf.get(d)?.override);

  const legend = (
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
      <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-white ring-1 ring-sand-300" />Available</span>
      <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-white ring-2 ring-sunset-500" />Custom price</span>
      {Object.entries(LABEL).map(([k, l]) => <span key={k} className="flex items-center gap-1"><span className={`h-3 w-3 rounded ${COLORS[k]}`} />{l}</span>)}
    </div>
  );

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
  const hidden = (
    <>
      <input type="hidden" name="vehicleId" value={vehicleId} /><input type="hidden" name="month" value={month} />
      <input type="hidden" name="dates" value={sel.join(",")} />
    </>
  );
  return (
    <div className="grid gap-6 pb-64 lg:grid-cols-[1fr_360px] lg:pb-0">
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-full bg-white p-0.5 ring-1 ring-sand-200" role="group" aria-label="Selection mode">
            <button type="button" onClick={() => { setRange(false); setAnchor(null); }} className={`rounded-full px-3 py-1.5 font-semibold ${!range ? "bg-forest-800 text-white" : "text-forest-800"}`} aria-pressed={!range}>Tap days</button>
            <button type="button" onClick={() => setRange(true)} className={`rounded-full px-3 py-1.5 font-semibold ${range ? "bg-forest-800 text-white" : "text-forest-800"}`} aria-pressed={range}>Range</button>
          </div>
          <button type="button" className="rounded-full bg-white px-3 py-1.5 font-medium ring-1 ring-sand-200" onClick={() => pick((d) => dow(d) === 5 || dow(d) === 6)}>Fri & Sat</button>
          <button type="button" className="rounded-full bg-white px-3 py-1.5 font-medium ring-1 ring-sand-200" onClick={() => pick((d) => dow(d) < 5)}>Sun–Thu</button>
          <button type="button" className="rounded-full bg-white px-3 py-1.5 font-medium ring-1 ring-sand-200" onClick={() => pick(() => true)}>Whole month</button>
          {sel.length > 0 && <button type="button" className="rounded-full px-3 py-1.5 font-medium text-red-700" onClick={() => { setSel([]); setAnchor(null); }}>Clear</button>}
        </div>
        <div className="card p-2 sm:p-4">
          <div className="grid grid-cols-7 gap-1 text-center text-[0.7rem] font-semibold uppercase text-muted">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d}>{d}</div>)}</div>
          <div className="mt-1 grid grid-cols-7 gap-1" data-testid="price-calendar">
            {Array.from({ length: first }).map((_, i) => <div key={`e${i}`} />)}
            {days.map((d) => {
              const e = at(d), p = priceOf.get(d), past = d < today, chosen = isSel(d);
              const tone = chosen ? "bg-forest-800 text-white ring-2 ring-forest-950" : e ? COLORS[e.kind] : past ? "bg-sand-100 text-muted" : "bg-white ring-1 ring-sand-200 hover:bg-sand-100";
              return (
                <button key={d} type="button" onClick={() => tap(d)} disabled={past} data-date={d} data-price={p?.cents}
                  aria-pressed={chosen} aria-label={`${short(d)}${p ? `, ${exact(p.cents)}${p.override ? " custom price" : ""}` : ""}${e ? `, ${LABEL[e.kind]}: ${e.title}` : ", available"}`}
                  className={`relative flex h-16 flex-col items-start justify-between rounded-lg p-1 text-left sm:h-20 sm:p-1.5 ${tone} ${p?.override && !chosen ? "outline outline-2 -outline-offset-2 outline-sunset-500" : ""} ${d === today ? "font-bold" : ""} ${anchor === d ? "animate-pulse" : ""}`}>
                  <span className="text-xs font-semibold">{Number(d.slice(8))}</span>
                  {e && e.start === d && <span className="line-clamp-1 hidden text-[0.6rem] leading-tight sm:block">{e.title}</span>}
                  {p && !past && <span className={`text-[0.7rem] font-semibold tabular-nums sm:text-xs ${chosen || e ? "" : p.override ? "text-sunset-700" : "text-forest-900"}`}>{money(p.cents)}</span>}
                </button>
              );
            })}
          </div>
          {legend}
        </div>
        <p className="mt-2 text-xs text-muted">{range ? (anchor ? "Now tap the last night of the range." : "Tap the first night, then the last night.") : "Tap nights to select or unselect them, then Edit to set a price, adjust or block."} Nights already reserved or requested by a guest keep the price they were quoted and can't be repriced.</p>
      </div>

      <div className="space-y-4">
        {sel.length > 0 && (
          <div className="fixed inset-x-0 bottom-16 z-30 max-h-[62dvh] overflow-y-auto rounded-t-2xl border-t border-sand-200 bg-white p-4 shadow-[0_-12px_30px_-12px_rgb(0_0_0/0.3)] lg:static lg:max-h-none lg:rounded-2xl lg:border lg:shadow-none" data-testid="selection-panel">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-forest-900">{sel.length} night{sel.length > 1 ? "s" : ""} selected
                <span className="block text-xs font-normal text-muted">{short(sel[0])}{sel.length > 1 ? ` → ${short(sel[sel.length - 1])}` : ""} · now {Math.min(...selPrices) === Math.max(...selPrices) ? exact(selPrices[0]) : `${exact(Math.min(...selPrices))}–${exact(Math.max(...selPrices))}`}</span></p>
              <div className="flex shrink-0 items-center gap-2">
                <button type="button" data-testid="panel-toggle" className="btn btn-dark !min-h-10 !px-4 text-sm lg:hidden" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? "Hide" : "Edit"}</button>
                <button type="button" className="text-sm text-muted underline" onClick={() => { setSel([]); setAnchor(null); setOpen(false); }}>Clear</button>
              </div>
            </div>
            <div className={`${open ? "" : "hidden"} lg:block`}>
            <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-sand-100 p-1 text-sm font-semibold" role="tablist">
              {([["price", "Set price"], ["adjust", "Adjust"], ["block", "Block"]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-lg py-2 ${tab === k ? "bg-white shadow-sm" : "text-muted"}`}>{l}</button>)}
            </div>
            {tab === "price" && (
              <form action={setPrices} className="mt-3 space-y-3">{hidden}<input type="hidden" name="op" value="set" />
                <label className="block"><span className="label">Nightly price for the selected nights ($)</span><input className="input text-lg" name="amount" type="number" step="0.01" min="1" inputMode="decimal" required placeholder={(selPrices[0] / 100).toFixed(0)} /></label>
                <button className="btn btn-dark w-full">Save price</button>
              </form>
            )}
            {tab === "adjust" && (
              <form action={setPrices} className="mt-3 space-y-3">{hidden}<input type="hidden" name="op" value="adjust" />
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <label className="flex items-center justify-center gap-2 rounded-xl border border-sand-200 p-2 has-[:checked]:border-forest-800 has-[:checked]:bg-forest-100"><input type="radio" name="direction" value="down" defaultChecked className="sr-only" />Lower ↓</label>
                  <label className="flex items-center justify-center gap-2 rounded-xl border border-sand-200 p-2 has-[:checked]:border-forest-800 has-[:checked]:bg-forest-100"><input type="radio" name="direction" value="up" className="sr-only" />Raise ↑</label>
                </div>
                <div className="flex gap-2">
                  <input className="input text-lg" name="amount" type="number" step="0.01" min="0.01" inputMode="decimal" required placeholder="10" aria-label="Amount" />
                  <select className="input !w-28" name="unit" aria-label="Unit" defaultValue="pct"><option value="pct">%</option><option value="usd">$</option></select>
                </div>
                <p className="text-xs text-muted">Applied to each night&apos;s current price and saved as a custom price.</p>
                <button className="btn btn-dark w-full">Apply adjustment</button>
              </form>
            )}
            {tab === "block" && (
              <form action={block} className="mt-3 space-y-3">{hidden}
                <div className="grid grid-cols-3 gap-2">
                  {[["blocked", "Block"], ["maintenance", "Maintenance"], ["external", "Booked elsewhere"]].map(([k, l], i) => (
                    <label key={k} className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-sand-200 p-2 text-center text-xs has-[:checked]:border-forest-800 has-[:checked]:bg-forest-100"><input type="radio" name="kind" value={k} defaultChecked={i === 0} className="sr-only" /><span className={`h-3 w-3 rounded ${COLORS[k]}`} />{l}</label>
                  ))}
                </div>
                <input className="input" name="label" placeholder="Note (e.g. 'Family trip', 'Oil change')" aria-label="Note" />
                <button className="btn btn-dark w-full">Block {sel.length} night{sel.length > 1 ? "s" : ""}</button>
                {sel.length > 0 && <Link className="block text-center text-xs text-forest-800 underline" href={`/admin/bookings/new?vehicle=${vehicleId}&start=${sel[0]}&end=${add(sel[sel.length - 1], 1)}`}>Or create a manual booking for {short(sel[0])} → {short(add(sel[sel.length - 1], 1))}</Link>}
              </form>
            )}
            {anyCustom && tab !== "block" && (
              <form action={setPrices} className="mt-3 border-t border-sand-100 pt-3">{hidden}<input type="hidden" name="op" value="reset" />
                <button className="w-full rounded-xl py-2 text-sm font-semibold text-sunset-700 hover:bg-sand-100">Reset to standard pricing</button>
              </form>
            )}
            </div>
          </div>
        )}
        <div className="card p-4">
          <h2 className="font-semibold text-forest-900">This month</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {entries.filter((e) => e.vehicle_id === vehicleId).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 rounded-lg bg-sand-50 p-2">
                <span className="min-w-0"><span className={`mr-2 inline-block h-2.5 w-2.5 rounded ${COLORS[e.kind]}`} />{e.booking_id ? <Link className="underline" href={`/admin/bookings/${e.booking_id}`}>{e.title}</Link> : e.title}
                  <span className="block text-xs text-muted">{short(e.start)} → {short(e.end)} · {LABEL[e.kind]}{e.kind === "hold" && e.expires_at ? ` · hold until ${fmtDay(e.expires_at)}` : ""}</span></span>
                {!e.booking_id && e.kind !== "hold" && <form action={unblock}><input type="hidden" name="blockId" value={e.id} /><input type="hidden" name="vehicleSel" value={vehicleId} /><input type="hidden" name="month" value={month} /><button className="text-xs font-medium text-red-700 underline">Remove</button></form>}
              </li>
            ))}
            {entries.filter((e) => e.vehicle_id === vehicleId).length === 0 && <li className="text-muted">Nothing booked or blocked.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
