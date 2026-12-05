"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const plus = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

/**
 * Homepage search: RV (when more than one is published), pickup and return dates, then straight to that RV's live
 * calendar and itemized quote with the dates filled in. Native date pickers: the phone's own calendar on mobile.
 */
export function AvailabilitySearch({ vehicles, today, minNights, earliest }: { vehicles: { slug: string; name: string }[]; today: string; minNights: number; earliest: string }) {
  const router = useRouter();
  const [slug, setSlug] = useState(vehicles[0]?.slug ?? "");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [err, setErr] = useState("");
  if (!vehicles.length) return null;

  function go(e: React.FormEvent) {
    e.preventDefault();
    if (!start || !end) { router.push(`/rvs/${slug}#availability`); return; }
    if (end <= start) { setErr("Return must be after pickup."); return; }
    router.push(`/rvs/${slug}?start=${start}&end=${end}#availability`);
  }
  const field = "block rounded-xl px-4 py-2.5 transition focus-within:bg-sand-50 hover:bg-sand-50";
  return (
    <form onSubmit={go} className="rounded-2xl bg-white p-2 shadow-[var(--shadow-lift)] ring-1 ring-black/5 sm:rounded-full" aria-label="Check availability" data-testid="availability-search">
      <div className="grid gap-1 sm:flex sm:items-center">
        {vehicles.length > 1 && (
          <label className={`${field} sm:flex-1`}>
            <span className="block text-[0.7rem] font-semibold uppercase tracking-wider text-muted">Motorhome</span>
            <select className="w-full bg-transparent text-[0.95rem] font-medium text-forest-950 outline-none" value={slug} onChange={(e) => setSlug(e.target.value)}>
              {vehicles.map((v) => <option key={v.slug} value={v.slug}>{v.name}</option>)}
            </select>
          </label>
        )}
        <div className="grid grid-cols-2 gap-1 sm:flex sm:flex-[1.6]">
          <label className={`${field} sm:flex-1 sm:border-l sm:border-line`}>
            <span className="block text-[0.7rem] font-semibold uppercase tracking-wider text-muted">Pickup</span>
            <input type="date" className="w-full bg-transparent text-[0.95rem] font-medium text-forest-950 outline-none" min={earliest} value={start}
              onChange={(e) => { const s = e.target.value; setStart(s); setErr(""); if (s && (!end || end <= s)) setEnd(plus(s, Math.max(1, minNights))); }} aria-label="Pickup date" />
          </label>
          <label className={`${field} sm:flex-1 sm:border-l sm:border-line`}>
            <span className="block text-[0.7rem] font-semibold uppercase tracking-wider text-muted">Return</span>
            <input type="date" className="w-full bg-transparent text-[0.95rem] font-medium text-forest-950 outline-none" min={start ? plus(start, 1) : plus(earliest, 1)} value={end}
              onChange={(e) => { setEnd(e.target.value); setErr(""); }} aria-label="Return date" />
          </label>
        </div>
        <button className="btn btn-primary w-full !min-h-12 sm:w-auto sm:!px-7">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          Check availability
        </button>
      </div>
      {err && <p role="alert" className="px-4 pb-1 pt-2 text-sm text-red-700">{err}</p>}
      <span className="sr-only">Today is {today}.</span>
    </form>
  );
}
