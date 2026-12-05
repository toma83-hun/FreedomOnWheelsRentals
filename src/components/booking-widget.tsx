"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { depositLabel } from "@/lib/pricing";
import { PaymentSchedule } from "./payment-terms";

type QuoteLine = { code: string; label: string; detail?: string; kind: string; amountCents: number };
type Quote = {
  ok: boolean; errors: string[]; nights: number; lines: QuoteLine[]; totalCents: number; depositCents: number;
  reservationPaymentCents: number; balanceCents: number; balanceDueDate: string | null; payInFull: boolean; promoError: string | null;
  mileage: { includedMiles: number | null; extraMileCents: number }; generator: { includedHours: number | null; extraHourCents: number }; minNights: number;
};
type Extra = { id: string; name: string; description: string | null; calc: string; amount_cents: number; max_qty: number };

const money = (c: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const pretty = (s: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${s}T00:00:00Z`));

export function BookingWidget({ slug, minNights, petsAllowed, deliveryOffered, extras, pricingConfirmed, showGenerator, initialStart, initialEnd, bookingOpen = true }: {
  slug: string; minNights: number; petsAllowed: boolean | null; deliveryOffered: boolean; extras: Extra[]; pricingConfirmed: boolean; showGenerator: boolean;
  initialStart?: string; initialEnd?: string; bookingOpen?: boolean;
}) {
  // Opens on the month of the dates chosen in the homepage search, if any.
  const [month, setMonth] = useState(() => { if (initialStart) return new Date(`${initialStart.slice(0, 7)}-01T00:00:00Z`); const d = new Date(); return new Date(Date.UTC(d.getFullYear(), d.getMonth(), 1)); });
  const [unavailable, setUnavailable] = useState<Set<string>>(new Set());
  const [asOf, setAsOf] = useState<string | null>(null);
  const [availError, setAvailError] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(initialStart ?? null);
  const [end, setEnd] = useState<string | null>(initialEnd ?? null);
  const [pets, setPets] = useState(false);
  const [selExtras, setSelExtras] = useState<Record<string, number>>({});
  const [promo, setPromo] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(false);
  const trackedRange = useRef<string | null>(null);

  // First-party, cookieless funnel event: once per quoted date range (not on every extras/promo change).
  function beacon(name: "quote_started" | "request_started") {
    try {
      const body = JSON.stringify({ name, path: window.location.pathname });
      if (navigator.sendBeacon) navigator.sendBeacon("/api/analytics", new Blob([body], { type: "application/json" }));
      else fetch("/api/analytics", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
    } catch { /* analytics must never break booking */ }
  }

  const loadAvailability = useCallback(async () => {
    if (!navigator.onLine) { setAvailError("You're offline. Availability can't be confirmed until you reconnect."); return; }
    try {
      const from = iso(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - 1, 1)));
      const r = await fetch(`/api/availability?vehicle=${encodeURIComponent(slug)}&from=${from}&to=${addDays(from, 200)}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      const data = await r.json();
      setUnavailable(new Set(data.unavailable));
      setAsOf(data.generatedAt);
      setAvailError(null);
    } catch { setAvailError("Couldn't load live availability. Please try again."); }
  }, [month, slug]);

  useEffect(() => { loadAvailability(); }, [loadAvailability]);
  useEffect(() => {
    const onFocus = () => loadAvailability();
    window.addEventListener("focus", onFocus); window.addEventListener("online", onFocus);
    return () => { window.removeEventListener("focus", onFocus); window.removeEventListener("online", onFocus); };
  }, [loadAvailability]);

  const rangeBlocked = useCallback((a: string, b: string) => { for (let d = a; d < b; d = addDays(d, 1)) if (unavailable.has(d)) return true; return false; }, [unavailable]);

  function pick(d: string) {
    if (!start || (start && end) || d <= start) { setStart(d); setEnd(null); setQuote(null); return; }
    if (rangeBlocked(start, d)) { setStart(d); setEnd(null); return; }
    setEnd(d);
  }

  useEffect(() => {
    if (!start || !end || !bookingOpen) return;
    const ctrl = new AbortController();
    setLoading(true);
    fetch("/api/quote", {
      method: "POST", headers: { "content-type": "application/json" }, signal: ctrl.signal,
      body: JSON.stringify({ vehicle: slug, start, end, pets, extras: Object.entries(selExtras).filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty })), promoCode: promo || null }),
    }).then((r) => r.json()).then((d) => {
      setQuote(d.quote ?? null);
      const range = `${start}|${end}`;
      if (d.quote && trackedRange.current !== range) { trackedRange.current = range; beacon("quote_started"); }
    }).catch(() => {}).finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [start, end, pets, selExtras, promo, slug, bookingOpen]);

  const days = useMemo(() => {
    const first = month.getUTCDay();
    const n = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
    return [...Array(first).fill(null), ...Array.from({ length: n }, (_, i) => iso(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), i + 1))))];
  }, [month]);

  const today = iso(new Date());
  const params = new URLSearchParams();
  if (start) params.set("start", start);
  if (end) params.set("end", end);
  if (pets) params.set("pets", "1");
  if (promo) params.set("promo", promo);
  const ex = Object.entries(selExtras).filter(([, q]) => q > 0).map(([id, q]) => `${id}:${q}`).join(",");
  if (ex) params.set("extras", ex);

  return (
    <div className="card p-5 sm:p-6" id="book">
      <div className="flex items-center justify-between">
        <h2 className="text-xl text-forest-950">Your dates</h2>
        <div className="flex gap-1">
          <button type="button" aria-label="Previous month" className="h-10 w-10 rounded-full hover:bg-sand-100" onClick={() => setMonth(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() - 1, 1)))}>‹</button>
          <button type="button" aria-label="Next month" className="h-10 w-10 rounded-full hover:bg-sand-100" onClick={() => setMonth(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1)))}>›</button>
        </div>
      </div>
      <p className="mt-1 text-sm font-medium text-forest-800" aria-live="polite">{new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(month)}</p>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[0.7rem] font-semibold uppercase text-muted" aria-hidden="true">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => <div key={d}>{d}</div>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1" role="group" aria-label="Choose pickup and return dates">
        {days.map((d, i) => {
          if (!d) return <div key={`b${i}`} />;
          const past = d < today;
          const blocked = unavailable.has(d);
          // A blocked night can still be a return day if the previous night is free.
          const canReturn = !!start && !end && d > start && !rangeBlocked(start, d);
          const disabled = past || (blocked && !canReturn);
          const inRange = start && end && d > start && d < end;
          const isEdge = d === start || d === end;
          return (
            <button key={d} type="button" disabled={disabled} onClick={() => pick(d)} aria-pressed={!!isEdge}
              aria-label={`${pretty(d)}${blocked ? ", unavailable" : ""}`}
              className={`relative h-10 rounded-lg text-sm transition ${isEdge ? "bg-forest-800 font-semibold text-white" : inRange ? "bg-forest-100 text-forest-900" : disabled ? "cursor-not-allowed text-zinc-400 line-through" : "text-forest-900 hover:bg-sand-100"}`}>
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded bg-forest-800 align-middle" />Selected</span>
        <span><span className="mr-1 align-middle text-zinc-500 line-through" aria-hidden="true">12</span>Unavailable</span>
        {asOf && <span>Live availability · checked {new Date(asOf).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>}
      </div>
      {availError && <p role="alert" className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{availError}</p>}

      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl border border-sand-200 px-3 py-2"><span className="block text-xs text-muted">Pickup</span>{start ? pretty(start) : "Select"}</div>
        <div className="rounded-xl border border-sand-200 px-3 py-2"><span className="block text-xs text-muted">Return</span>{end ? pretty(end) : "Select"}</div>
      </div>
      {minNights > 1 && <p className="mt-2 text-xs text-muted">{minNights}-night minimum (may be longer on holidays and events).</p>}

      {petsAllowed !== false && (
        <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-forest-800" checked={pets} onChange={(e) => setPets(e.target.checked)} />Traveling with pets{petsAllowed == null && <span className="text-xs text-muted">(subject to approval)</span>}</label>
      )}
      {extras.length > 0 && (
        <fieldset className="mt-4">
          <legend className="text-sm font-semibold text-forest-900">Optional extras</legend>
          <ul className="mt-2 space-y-2">
            {extras.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-forest-800" checked={!!selExtras[x.id]} onChange={(e) => setSelExtras({ ...selExtras, [x.id]: e.target.checked ? 1 : 0 })} />{x.name}</label>
                <span className="text-muted">{money(x.amount_cents)}{x.calc === "per_night" ? "/night" : ""}</span>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-medium text-forest-800">Have a promo code?</summary>
        <input className="input mt-2" value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase().slice(0, 40))} placeholder="Enter code" aria-label="Promo code" />
      </details>

      {loading && <p className="mt-4 text-sm text-muted" aria-live="polite">Calculating…</p>}
      {!bookingOpen && (
        <div className="mt-5 border-t border-sand-200 pt-4" data-testid="booking-closed">
          <p className="font-semibold text-forest-900">Request a quote for your dates</p>
          <p className="mt-1 text-sm text-muted">Online reservations open soon. Send us your dates and we'll reply personally with availability and a full quote. Nothing is reserved or charged.</p>
          <Link href={`/contact?rv=${encodeURIComponent(slug)}${start ? `&start=${start}` : ""}${end ? `&end=${end}` : ""}`} className="btn btn-primary mt-4 w-full">Ask about {start && end ? "these dates" : "your dates"}</Link>
        </div>
      )}
      {bookingOpen && quote && !loading && (
        <div className="mt-5 border-t border-sand-200 pt-4" aria-live="polite">
          {quote.errors.length > 0 && <ul className="mb-3 space-y-1 text-sm text-red-700">{quote.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          {quote.promoError && promo && <p className="mb-2 text-sm text-red-700">{quote.promoError}</p>}
          <table className="w-full text-sm">
            <caption className="sr-only">Itemized quote</caption>
            <tbody>
              {quote.lines.map((l, i) => (
                <tr key={i} className={l.kind === "discount" ? "text-emerald-700" : ""}>
                  <th scope="row" className="py-1 text-left font-normal">{l.label}{l.detail && <span className="block text-xs text-muted">{l.detail}</span>}</th>
                  <td className="py-1 text-right align-top tabular-nums">{money(l.amountCents)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-sand-200 text-base font-semibold"><th scope="row" className="pt-3 text-left">Total ({quote.nights} nights)</th><td className="pt-3 text-right tabular-nums">{money(quote.totalCents)}</td></tr>
            </tfoot>
          </table>
          {quote.ok && <PaymentSchedule className="mt-3" fmt={money} totalCents={quote.totalCents} reservationCents={quote.reservationPaymentCents} balanceCents={quote.balanceCents}
            balanceDue={quote.balanceDueDate ? pretty(quote.balanceDueDate) : null} payInFull={quote.payInFull} depositText={depositLabel(quote.depositCents, pricingConfirmed, money)} />}
          <dl className="mt-2 space-y-1 px-3 text-xs text-forest-900">
            <div className="flex justify-between"><dt>Included miles</dt><dd>{quote.mileage.includedMiles == null ? "Unlimited" : `${quote.mileage.includedMiles} mi, then ${money(quote.mileage.extraMileCents)}/mi`}</dd></div>
            {showGenerator && <div className="flex justify-between"><dt>Generator</dt><dd>{quote.generator.includedHours == null ? "Unlimited" : `${quote.generator.includedHours} hrs included`}</dd></div>}
          </dl>
          {!pricingConfirmed && <p className="mt-3 text-xs text-amber-800">Preview pricing — rates are being finalized and may change before launch.</p>}
          {quote.ok ? (
            <Link href={`/book/${slug}?${params.toString()}`} onClick={() => beacon("request_started")} className="btn btn-primary mt-4 w-full">Request to book</Link>
          ) : null}
          <p className="mt-2 text-center text-xs text-muted">You won't be charged until we approve your request.</p>
        </div>
      )}
    </div>
  );
}
