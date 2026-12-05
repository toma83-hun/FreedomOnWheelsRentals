import Link from "next/link";
import { paymentLabel } from "@/lib/payment-labels";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { prettyDate, todayLA, fmtDay } from "@/lib/dates";
import { usd } from "@/lib/money";
import { financeSummary, periodFor, utilization } from "@/lib/reports";
import { StatusBadge } from "@/components/ui";
import { AdminPage, Field, Panel, Stat, Submit } from "../_ui";
import { addExpense, deleteExpense, saveOwner, recordPayout } from "./actions";

export const metadata = { title: "Finance" };
const PERIODS = [["7d", "7 days"], ["30d", "30 days"], ["90d", "90 days"], ["ytd", "Year to date"], ["12m", "12 months"]] as const;

export default async function Finance({ searchParams }: { searchParams: Promise<{ period?: string; msg?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const key = (PERIODS.find((p) => p[0] === sp.period)?.[0] ?? "30d") as (typeof PERIODS)[number][0];
  const period = periodFor(key);
  const [f, util, vehicles, expenses, owners, payments] = await Promise.all([
    financeSummary(period), utilization(period), q<{ id: string; name: string; owner_id: string | null }>("SELECT id, name, owner_id FROM vehicles ORDER BY sort_order"),
    q<{ id: string; category: string; description: string | null; amount_cents: number; incurred_on: string; vname: string | null }>("SELECT e.id, e.category, e.description, e.amount_cents, e.incurred_on, v.name vname FROM expenses e LEFT JOIN vehicles v ON v.id=e.vehicle_id WHERE e.incurred_on >= $1 AND e.incurred_on < $2 ORDER BY e.incurred_on DESC", [period.from, period.to]),
    q<{ id: string; name: string; email: string | null; phone: string | null; owner_share_bps: number; is_business: boolean; payout_notes: string | null; paid: number }>("SELECT o.*, coalesce((SELECT sum(amount_cents) FROM owner_payouts p WHERE p.owner_id=o.id AND p.paid_at >= $1 AND p.paid_at < $2),0)::int paid FROM vehicle_owners o ORDER BY is_business DESC, name", [period.from, period.to]),
    q<{ id: string; booking_id: string; ref: string; purpose: string; provider: string; status: string; amount_cents: number; refunded_cents: number; paid_at: string }>("SELECT p.id, p.booking_id, b.ref, p.purpose, p.provider, p.status, p.amount_cents, p.refunded_cents, p.paid_at FROM payments p JOIN bookings b ON b.id=p.booking_id WHERE p.paid_at >= $1 AND p.paid_at < $2 ORDER BY p.paid_at DESC LIMIT 100", [period.from, period.to]),
  ]);
  const vehExpense = await q<{ vehicle_id: string; cents: number }>("SELECT vehicle_id, sum(amount_cents)::int cents FROM expenses WHERE vehicle_id IS NOT NULL AND incurred_on >= $1 AND incurred_on < $2 GROUP BY vehicle_id", [period.from, period.to]);
  // Owner share = owner_share_bps × (vehicle revenue − vehicle-specific expenses). Configurable per owner; never hardcoded.
  const ownerRows = owners.map((o) => {
    const vs = vehicles.filter((v) => v.owner_id === o.id);
    const net = vs.reduce((s, v) => s + (f.byVehicle.find((x) => x.vehicle_id === v.id)?.cents ?? 0) - (vehExpense.find((x) => x.vehicle_id === v.id)?.cents ?? 0), 0);
    return { ...o, vehicles: vs.map((v) => v.name), net, share: Math.round((net * o.owner_share_bps) / 10000) };
  });
  return (
    <AdminPage title="Finance" sp={sp} subtitle={`${prettyDate(period.from)} – ${prettyDate(todayLA())}`}>
      <div className="mb-4 flex gap-2 overflow-x-auto">{PERIODS.map(([k, l]) => <Link key={k} href={`/admin/finance?period=${k}`} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${k === key ? "bg-forest-800 text-white" : "bg-white ring-1 ring-sand-200"}`}>{l}</Link>)}</div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Revenue received" value={usd(f.revenueCents)} hint="net of refunds, excl. deposits" />
        <Stat label="Expenses" value={usd(f.expensesCents)} />
        <Stat label="Net" value={usd(f.revenueCents - f.expensesCents)} />
        <Stat label="Refunds issued" value={usd(f.refundsCents)} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Revenue by RV"><table className="w-full text-sm"><tbody>{f.byVehicle.map((v) => { const u = util.find((x) => x.id === v.vehicle_id); return <tr key={v.vehicle_id} className="border-b border-sand-100"><td className="py-2">{v.name}</td><td className="text-right text-muted">{u ? `${u.booked} nights · ${u.pct}% utilized` : ""}</td><td className="text-right font-medium">{usd(v.cents)}</td></tr>; })}</tbody></table></Panel>
        <Panel title="Bookings by source (by pickup date)"><table className="w-full text-sm"><tbody>{f.bySource.map((s) => <tr key={s.source} className="border-b border-sand-100"><td className="py-2 capitalize">{s.source}</td><td className="text-right text-muted">{s.bookings} bookings</td><td className="text-right font-medium">{usd(s.booked_cents)}</td></tr>)}{f.bySource.length === 0 && <tr><td className="text-muted">No bookings in period.</td></tr>}</tbody></table>
          <p className="mt-2 text-xs text-muted">Direct bookings avoid marketplace commission. Track marketplace bookings as manual bookings to compare.</p></Panel>
        <Panel title="Outstanding balances">{f.outstanding.length === 0 ? <p className="text-sm text-muted">None.</p> : <ul className="space-y-1 text-sm">{f.outstanding.map((o) => <li key={o.id} className="flex justify-between"><Link className="underline" href={`/admin/bookings/${o.id}`}>{o.ref}</Link><span>{usd(o.balance, { cents: true })} {o.balance_due_date && <span className="text-xs text-muted">due {prettyDate(o.balance_due_date)}</span>}</span></li>)}</ul>}</Panel>
        <Panel title="Security deposits held">{f.deposits.length === 0 ? <p className="text-sm text-muted">None.</p> : <ul className="space-y-1 text-sm">{f.deposits.map((d) => <li key={d.id} className="flex justify-between"><Link className="underline" href={`/admin/bookings/${d.booking_id}`}>{d.ref}</Link><span>{usd(d.amount_cents)} <StatusBadge status={d.status} /></span></li>)}</ul>}</Panel>
      </div>
      <Panel title="Payment history" className="mt-6">
        <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm"><thead><tr className="text-left text-xs text-muted"><th className="py-1">Date</th><th>Booking</th><th>Type</th><th>Method</th><th>Status</th><th className="text-right">Amount</th></tr></thead>
          <tbody>{payments.map((p) => <tr key={p.id} className="border-t border-sand-100"><td className="py-1.5">{fmtDay(p.paid_at)}</td><td><Link className="underline" href={`/admin/bookings/${p.booking_id}`}>{p.ref}</Link></td><td>{paymentLabel(p.purpose)}</td><td>{p.provider}</td><td><StatusBadge status={p.status} /></td><td className="text-right">{usd(p.amount_cents - p.refunded_cents, { cents: true })}</td></tr>)}</tbody></table></div>
        <a className="mt-3 inline-block text-sm underline" href={`/api/admin/export?type=payments&from=${period.from}&to=${period.to}`}>Download CSV</a>
      </Panel>
      <Panel title="Operating expenses" className="mt-6">
        <ul className="space-y-1 text-sm">{expenses.map((e) => <li key={e.id} className="flex items-center justify-between gap-2 border-b border-sand-100 py-1.5"><span>{e.incurred_on} · {e.category}{e.vname ? ` · ${e.vname}` : ""}{e.description ? ` — ${e.description}` : ""}</span><span className="flex items-center gap-3">{usd(e.amount_cents, { cents: true })}<form action={deleteExpense}><input type="hidden" name="expenseId" value={e.id} /><input type="hidden" name="period" value={key} /><button className="text-xs text-red-700" aria-label="Delete expense">✕</button></form></span></li>)}</ul>
        <form action={addExpense} className="mt-4 grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="period" value={key} />
          <Field label="Date" name="incurred_on" type="date" defaultValue={todayLA()} required />
          <div><label className="label">Category</label><select className="input" name="category">{["Maintenance & repairs", "Insurance", "Cleaning", "Fuel & propane", "Storage", "Starlink & subscriptions", "Registration & fees", "Supplies", "Software & hosting", "Loan payment", "Other"].map((c) => <option key={c}>{c}</option>)}</select></div>
          <div><label className="label">RV</label><select className="input" name="vehicle_id"><option value="">Business-wide</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
          <Field label="Amount ($)" name="amount" type="number" step="0.01" required /><Field label="Description" name="description" />
          <div><label className="label">Recurring</label><select className="input" name="recurring"><option value="">One-time</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></div>
          <div><Submit small>Add expense</Submit></div>
        </form>
      </Panel>
      <Panel title="Vehicle owners & revenue share" className="mt-6">
        <p className="mb-3 text-sm text-muted">For RVs managed on behalf of other owners. Owner share is applied to that vehicle's revenue minus its expenses for the period — e.g. a 60% owner share leaves a 40% management commission.</p>
        <ul className="space-y-3">{ownerRows.map((o) => (
          <li key={o.id} className="rounded-xl border border-sand-200 p-4 text-sm">
            <div className="flex flex-wrap justify-between gap-2"><strong>{o.name}{o.is_business && " (your business)"}</strong><span>Share {o.owner_share_bps / 100}% · net {usd(o.net)} · <strong>owner earnings {usd(o.share)}</strong>{!o.is_business && ` · paid ${usd(o.paid)}`}</span></div>
            <p className="text-xs text-muted">{o.vehicles.join(", ") || "No vehicles assigned"}</p>
            <details className="mt-2"><summary className="cursor-pointer text-xs underline">Edit</summary>
              <form action={saveOwner} className="mt-2 grid gap-2 sm:grid-cols-3"><input type="hidden" name="ownerId" value={o.id} /><input type="hidden" name="period" value={key} />
                <Field label="Name" name="name" defaultValue={o.name} /><Field label="Owner share %" name="share_pct" type="number" defaultValue={o.owner_share_bps / 100} /><Field label="Email" name="email" defaultValue={o.email} />
                <Field label="Phone" name="phone" defaultValue={o.phone} /><Field label="Payout notes" name="payout_notes" defaultValue={o.payout_notes} /><div className="flex items-end"><Submit small>Save</Submit></div></form>
              {!o.is_business && <form action={recordPayout} className="mt-3 grid gap-2 sm:grid-cols-4"><input type="hidden" name="ownerId" value={o.id} /><input type="hidden" name="period" value={key} />
                <Field label="Period start" name="period_start" type="date" defaultValue={period.from} /><Field label="Period end" name="period_end" type="date" defaultValue={todayLA()} /><Field label="Amount paid ($)" name="amount" type="number" step="0.01" defaultValue={(Math.max(0, o.share - o.paid) / 100).toFixed(2)} /><div className="flex items-end"><Submit small>Record payout</Submit></div></form>}
            </details>
          </li>))}</ul>
        <details className="mt-4"><summary className="btn btn-ghost cursor-pointer list-none">+ Add vehicle owner</summary>
          <form action={saveOwner} className="mt-3 grid gap-2 sm:grid-cols-3"><input type="hidden" name="period" value={key} /><Field label="Name" name="name" required /><Field label="Owner share %" name="share_pct" type="number" defaultValue={60} /><Field label="Email" name="email" /><Field label="Phone" name="phone" /><Field label="Payout notes" name="payout_notes" /><div className="flex items-end"><Submit small>Add owner</Submit></div></form></details>
      </Panel>
    </AdminPage>
  );
}
