import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { usd } from "@/lib/money";
import type { Extra, Fee, Promo, RateRule, Tax } from "@/lib/pricing";
import { AdminPage, Check, Field, Panel, Submit, dollars } from "../_ui";
import { saveRule, saveFee, saveExtra, saveTax, savePromo, deleteRow, savePolicy } from "./actions";

export const metadata = { title: "Pricing" };

function VehicleSelect({ vehicles, value }: { vehicles: { id: string; name: string }[]; value?: string | null }) {
  return <div><label className="label">Applies to</label><select className="input" name="vehicle_id" defaultValue={value ?? ""}><option value="">All RVs</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>;
}
function Del({ type, id }: { type: string; id: string }) {
  return <form action={deleteRow}><input type="hidden" name="type" value={type} /><input type="hidden" name="rowId" value={id} /><button className="text-xs text-red-700 underline">{type === "promo" ? "Deactivate" : "Delete"}</button></form>;
}

export default async function Pricing({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const [s, vehicles, rules, fees, extras, taxes, promos] = await Promise.all([
    getSettings(), q<{ id: string; name: string; base_nightly_cents: number }>("SELECT id, name, base_nightly_cents FROM vehicles ORDER BY sort_order"),
    q<RateRule>("SELECT * FROM rate_rules ORDER BY start_date"), q<Fee & { description: string | null }>("SELECT * FROM fees ORDER BY sort_order, name"),
    q<Extra & { description: string | null }>("SELECT * FROM extras ORDER BY sort_order, name"), q<Tax>("SELECT * FROM taxes ORDER BY name"),
    q<Promo & { description: string | null }>("SELECT * FROM promo_codes ORDER BY is_active DESC, code"),
  ]);
  const vname = (id: string | null) => (id ? vehicles.find((v) => v.id === id)?.name ?? "?" : "All RVs");
  return (
    <AdminPage title="Pricing" subtitle="Base nightly rates, deposits and mileage are set on each RV in Fleet." sp={sp}>
      {!s.site.pricingConfirmed && <p className="mb-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Pricing is marked <strong>unconfirmed</strong> — the website shows a "preview pricing" notice. The values filled in now (nightly rate, mileage, deposit, fees) are drafts and must be checked. Tick "Pricing confirmed" below when ready.</p>}
      <div className="space-y-6">
        <Panel title="Payment schedule & discounts">
          <form action={savePolicy} className="grid gap-4 sm:grid-cols-3">
            <Field label="Reservation payment (% of total)" name="reservation_pct" type="number" step="0.01" defaultValue={s.pricing.reservationPaymentBps / 100} hint="100 = pay in full at confirmation" />
            <Field label="Balance due (days before pickup)" name="balance_days" type="number" defaultValue={s.pricing.balanceDueDaysBefore} />
            <Field label="Returning guest discount (%)" name="returning_pct" type="number" step="0.01" defaultValue={s.pricing.returningCustomerBps / 100} hint="0 = off" />
            <Field label="Minimum notice (days)" name="min_lead" type="number" defaultValue={s.pricing.minLeadDays} />
            <Field label="Book up to (days ahead)" name="max_advance" type="number" defaultValue={s.pricing.maxAdvanceDays} />
            <Field label="Last-minute discount (%)" name="last_minute_pct" type="number" step="0.01" defaultValue={(s.pricing.lastMinuteBps ?? 0) / 100} hint="0 = off. Not applied to nights with a custom calendar price" />
            <Field label="…for pickups within (days)" name="last_minute_days" type="number" defaultValue={s.pricing.lastMinuteDays ?? 0} />
            <Field label="Length-of-stay discounts" name="los" textarea rows={3} defaultValue={s.pricing.lengthOfStayDiscounts.map((d) => `${d.minNights}: ${d.bps / 100}%`).join("\n")} hint="One per line, e.g. '7: 10%' (7+ nights get 10% off)" />
            <div className="sm:col-span-3"><Check name="stacking" label="Allow discounts to combine" defaultChecked={s.pricing.discountStacking} hint="Off = only the single largest discount applies" />
              <Check name="pricing_confirmed" label="Pricing confirmed — remove the 'preview pricing' notice" defaultChecked={s.site.pricingConfirmed} /></div>
            <div><Submit>Save</Submit></div>
          </form>
        </Panel>

        <Panel title="Seasonal, holiday & event rates">
          <p className="mb-3 text-sm text-muted">Base rates: {vehicles.map((v) => `${v.name} ${v.base_nightly_cents ? usd(v.base_nightly_cents) : "not set"}`).join(" · ")}. Higher priority wins when rules overlap (events/holidays default to 10, seasons to 0).</p>
          <ul className="space-y-3">{rules.map((r) => (
            <li key={r.id}><details className="rounded-xl border border-sand-200 p-3"><summary className="flex cursor-pointer flex-wrap justify-between gap-2 text-sm"><span><strong>{r.name}</strong> · {r.kind} · {vname(r.vehicle_id)}</span><span>{r.start_date} → {r.end_date} · {r.nightly_cents != null ? usd(r.nightly_cents) : "base"}{r.min_nights ? ` · min ${r.min_nights}` : ""}{!r.is_active && " · off"}</span></summary>
              <RuleForm vehicles={vehicles} r={r} /><div className="mt-2"><Del type="rule" id={r.id} /></div></details></li>))}</ul>
          <details className="mt-4"><summary className="btn btn-ghost cursor-pointer list-none">+ Add rate rule</summary><RuleForm vehicles={vehicles} /></details>
        </Panel>

        <Panel title="Fees">
          <ul className="space-y-3">{fees.map((f) => (
            <li key={f.id}><details className="rounded-xl border border-sand-200 p-3"><summary className="flex cursor-pointer flex-wrap justify-between gap-2 text-sm"><span><strong>{f.name}</strong> · {f.applies} · {vname(f.vehicle_id)}</span><span>{f.calc === "percent" ? `${f.amount_cents / 100}%` : `${usd(f.amount_cents, { cents: true })} ${f.calc.replace("_", " ")}`}{!f.is_active && " · off"}</span></summary>
              <FeeForm vehicles={vehicles} f={f} /><div className="mt-2"><Del type="fee" id={f.id} /></div></details></li>))}</ul>
          <details className="mt-4"><summary className="btn btn-ghost cursor-pointer list-none">+ Add fee</summary><FeeForm vehicles={vehicles} /></details>
        </Panel>

        <Panel title="Optional extras">
          <ul className="space-y-3">{extras.map((x) => (
            <li key={x.id}><details className="rounded-xl border border-sand-200 p-3"><summary className="flex cursor-pointer justify-between text-sm"><span><strong>{x.name}</strong> · {vname(x.vehicle_id)}</span><span>{usd(x.amount_cents, { cents: true })} {x.calc.replace("_", " ")}{!x.is_active && " · off"}</span></summary>
              <ExtraForm vehicles={vehicles} x={x} /><div className="mt-2"><Del type="extra" id={x.id} /></div></details></li>))}{extras.length === 0 && <li className="text-sm text-muted">No extras yet (e.g. camping chairs, bike rack, linens).</li>}</ul>
          <details className="mt-4"><summary className="btn btn-ghost cursor-pointer list-none">+ Add extra</summary><ExtraForm vehicles={vehicles} /></details>
        </Panel>

        <Panel title="Taxes">
          <p className="mb-3 text-sm text-muted">Confirm applicable taxes with your accountant. Taxes apply to items marked taxable.</p>
          <ul className="space-y-3">{taxes.map((t) => (
            <li key={t.id}><form action={saveTax} className="grid items-end gap-2 sm:grid-cols-[1fr_120px_auto_auto]"><input type="hidden" name="tid" value={t.id} />
              <Field label="Name" name="name" defaultValue={t.name} /><Field label="Rate %" name="rate" type="number" step="0.001" defaultValue={t.rate_bps / 100} /><Check name="is_active" label="Active" defaultChecked={t.is_active} /><Submit small>Save</Submit></form></li>))}</ul>
          <details className="mt-3"><summary className="btn btn-ghost cursor-pointer list-none">+ Add tax</summary><form action={saveTax} className="mt-3 grid items-end gap-2 sm:grid-cols-[1fr_120px_auto_auto]"><Field label="Name" name="name" /><Field label="Rate %" name="rate" type="number" step="0.001" /><Check name="is_active" label="Active" /><Submit small>Add</Submit></form></details>
        </Panel>

        <Panel title="Promo codes">
          <ul className="space-y-3">{promos.map((p) => (
            <li key={p.id}><details className="rounded-xl border border-sand-200 p-3"><summary className="flex cursor-pointer justify-between text-sm"><span><strong>{p.code}</strong> · {p.kind === "percent" ? `${p.amount / 100}%` : usd(p.amount)} off</span><span>{p.redemptions}{p.max_redemptions ? `/${p.max_redemptions}` : ""} used{!p.is_active && " · inactive"}</span></summary>
              <PromoForm vehicles={vehicles} p={p} /><div className="mt-2"><Del type="promo" id={p.id} /></div></details></li>))}</ul>
          <details className="mt-4"><summary className="btn btn-ghost cursor-pointer list-none">+ Add promo code</summary><PromoForm vehicles={vehicles} /></details>
        </Panel>
      </div>
    </AdminPage>
  );
}

function RuleForm({ vehicles, r }: { vehicles: { id: string; name: string }[]; r?: RateRule }) {
  return (
    <form action={saveRule} className="mt-3 grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="rid" value={r?.id ?? ""} />
      <Field label="Name" name="name" defaultValue={r?.name} placeholder="Summer 2027 / Coachella" />
      <div><label className="label">Type</label><select className="input" name="kind" defaultValue={r?.kind ?? "season"}><option value="season">Season</option><option value="holiday">Holiday</option><option value="event">Special event</option></select></div>
      <VehicleSelect vehicles={vehicles} value={r?.vehicle_id} />
      <Field label="First night" name="start_date" type="date" defaultValue={r?.start_date} required /><Field label="Last night" name="end_date" type="date" defaultValue={r?.end_date} required />
      <Field label="Priority" name="priority" type="number" defaultValue={r?.priority} />
      <Field label="Nightly ($)" name="nightly" type="number" step="0.01" defaultValue={dollars(r?.nightly_cents)} hint="Blank = base rate" />
      <Field label="Fri/Sat nightly ($)" name="weekend" type="number" step="0.01" defaultValue={dollars(r?.weekend_nightly_cents)} />
      <Field label="Minimum nights" name="min_nights" type="number" defaultValue={r?.min_nights} />
      <Check name="is_active" label="Active" defaultChecked={r?.is_active ?? true} /><div><Submit small>Save rule</Submit></div>
    </form>
  );
}
function FeeForm({ vehicles, f }: { vehicles: { id: string; name: string }[]; f?: Fee & { description: string | null } }) {
  return (
    <form action={saveFee} className="mt-3 grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="fid" value={f?.id ?? ""} />
      <Field label="Name" name="name" defaultValue={f?.name} required /><Field label="Code" name="code" defaultValue={f?.code} hint="cleaning, pet, delivery…" />
      <VehicleSelect vehicles={vehicles} value={f?.vehicle_id} />
      <div><label className="label">Calculation</label><select className="input" name="calc" defaultValue={f?.calc ?? "flat"}><option value="flat">Flat per booking</option><option value="per_night">Per night</option><option value="per_mile">Per delivery mile</option><option value="percent">% of rental</option></select></div>
      <Field label="Amount ($ or %)" name="amount" type="number" step="0.01" defaultValue={f ? (f.calc === "percent" ? f.amount_cents / 100 : dollars(f.amount_cents)) : ""} />
      <div><label className="label">Applies</label><select className="input" name="applies" defaultValue={f?.applies ?? "always"}><option value="always">Every booking</option><option value="pets">When pets come</option><option value="delivery">When delivery requested</option><option value="optional">When applicable (charged after the trip, not in quotes)</option></select></div>
      <div className="sm:col-span-2"><Field label="Description" name="description" defaultValue={f?.description} /></div>
      <div><Check name="taxable" label="Taxable" defaultChecked={f?.taxable ?? true} /><Check name="is_active" label="Active" defaultChecked={f?.is_active ?? true} /></div>
      <div><Submit small>Save fee</Submit></div>
    </form>
  );
}
function ExtraForm({ vehicles, x }: { vehicles: { id: string; name: string }[]; x?: Extra & { description: string | null } }) {
  return (
    <form action={saveExtra} className="mt-3 grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="xid" value={x?.id ?? ""} />
      <Field label="Name" name="name" defaultValue={x?.name} required /><VehicleSelect vehicles={vehicles} value={x?.vehicle_id} />
      <div><label className="label">Pricing</label><select className="input" name="calc" defaultValue={x?.calc ?? "flat"}><option value="flat">Flat</option><option value="per_night">Per night</option><option value="per_unit">Per item</option></select></div>
      <Field label="Price ($)" name="amount" type="number" step="0.01" defaultValue={dollars(x?.amount_cents)} /><Field label="Max quantity" name="max_qty" type="number" defaultValue={x?.max_qty ?? 1} />
      <Field label="Description" name="description" defaultValue={x?.description} />
      <div><Check name="taxable" label="Taxable" defaultChecked={x?.taxable ?? true} /><Check name="is_active" label="Active" defaultChecked={x?.is_active ?? true} /></div><div><Submit small>Save extra</Submit></div>
    </form>
  );
}
function PromoForm({ vehicles, p }: { vehicles: { id: string; name: string }[]; p?: Promo & { description: string | null } }) {
  return (
    <form action={savePromo} className="mt-3 grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="pid" value={p?.id ?? ""} />
      <Field label="Code" name="code" defaultValue={p?.code} required /><div><label className="label">Type</label><select className="input" name="kind" defaultValue={p?.kind ?? "percent"}><option value="percent">Percent off rental</option><option value="fixed">Fixed $ off</option></select></div>
      <Field label="Amount (% or $)" name="amount" type="number" step="0.01" defaultValue={p ? (p.kind === "percent" ? p.amount / 100 : dollars(p.amount)) : ""} />
      <Field label="Valid from (pickup)" name="valid_from" type="date" defaultValue={p?.valid_from} /><Field label="Valid to (pickup)" name="valid_to" type="date" defaultValue={p?.valid_to} />
      <Field label="Min nights" name="min_nights" type="number" defaultValue={p?.min_nights} /><Field label="Max uses" name="max_redemptions" type="number" defaultValue={p?.max_redemptions} />
      <VehicleSelect vehicles={vehicles} value={p?.vehicle_id} /><Field label="Description" name="description" defaultValue={p?.description} />
      <Check name="is_active" label="Active" defaultChecked={p?.is_active ?? true} /><div><Submit small>Save code</Submit></div>
    </form>
  );
}
