import { notFound } from "next/navigation";
import { paymentLabel } from "@/lib/payment-labels";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { paidCents, type Booking } from "@/lib/booking";
import { listPayments } from "@/lib/payments";
import { diffDays, prettyDate, todayLA, fmtDay } from "@/lib/dates";
import { usd, bpsToPct } from "@/lib/money";
import { cancellationRefund } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { StatusBadge } from "@/components/ui";
import { AdminPage, Check, Field, Panel, Submit, dollars } from "../../_ui";
import { EmailList, EmailStatus, bookingEmails } from "../../_email";
import { approve, decline, cancel, markStatus, modifyDates, addCharge, removeCharge, saveNotes, refund, manualPayment, deposit, reviewDocument } from "../actions";

export const metadata = { title: "Booking" };

export default async function AdminBooking({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const b = await one<Booking & { vname: string; name: string | null; email: string | null; phone: string | null; start_odometer: number | null; end_odometer: number | null; start_generator_hours: string | null; end_generator_hours: string | null; included_miles_per_night: number | null; extra_mile_cents: number }>(
    `SELECT b.*, v.name vname, v.included_miles_per_night, v.extra_mile_cents, u.name, u.email, u.phone FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id LEFT JOIN users u ON u.id=b.customer_id WHERE b.id=$1`, [id]);
  if (!b) notFound();
  const [payments, paid, events, docs, agreement, settings, prior, emails, afterTripFees, addOns] = await Promise.all([
    listPayments(id), paidCents(id),
    q<{ type: string; message: string | null; created_at: string }>("SELECT type, message, created_at FROM booking_events WHERE booking_id=$1 ORDER BY created_at DESC", [id]),
    q<{ id: string; kind: string; filename: string; status: string; mime: string }>("SELECT id, kind, filename, status, mime FROM documents WHERE booking_id=$1 ORDER BY created_at DESC", [id]),
    one<{ id: string; status: string; signed_at: string | null; signer_name: string | null }>("SELECT id, status, signed_at, signer_name FROM agreements WHERE booking_id=$1 AND status IN ('pending','signed')", [id]),
    getSettings(),
    b.customer_id ? one<{ n: number }>("SELECT count(*)::int n FROM bookings WHERE customer_id=$1 AND status='completed' AND id<>$2", [b.customer_id, id]) : null,
    bookingEmails(id),
    q<{ name: string; calc: string; amount_cents: number }>("SELECT name, calc, amount_cents FROM fees WHERE is_active AND applies='optional' AND (vehicle_id IS NULL OR vehicle_id=$1) ORDER BY sort_order", [b.vehicle_id]),
    q<{ id: string; name: string; calc: string; amount_cents: number }>("SELECT id, name, calc, amount_cents FROM extras WHERE is_active AND (vehicle_id IS NULL OR vehicle_id=$1) ORDER BY sort_order, name", [b.vehicle_id]),
  ]);
  const payEmail = emails.find((e) => e.audience === "customer" && e.subject.startsWith("Approved"));
  const balance = Math.max(0, b.total_cents - paid);
  const nights = diffDays(b.start_date, b.end_date);
  const refundHint = cancellationRefund(paid, diffDays(todayLA(), b.start_date), settings.booking.cancellationTiers);
  const miles = b.start_odometer != null && b.end_odometer != null ? b.end_odometer - b.start_odometer : null;
  const extraMiles = miles != null && b.included_miles_per_night != null ? Math.max(0, miles - b.included_miles_per_night * nights) : 0;
  const lines = (b.quote?.lines ?? []) as { label: string; detail?: string; amountCents: number; added?: boolean; id?: string }[];
  const openForChanges = ["requested", "approved", "confirmed", "active"].includes(b.status);
  const notify = <Check name="notify" label="Email the guest about this change" defaultChecked={!!b.customer_id} />;
  const hid = <><input type="hidden" name="id" value={b.id} /></>;
  return (
    <AdminPage title={`${b.name ?? "Booking"} · ${b.ref}`} subtitle={`${b.vname} · ${prettyDate(b.start_date)} → ${prettyDate(b.end_date)} · ${nights} nights · via ${b.source}`} sp={sp}
      actions={<StatusBadge status={b.status} />}>
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          {(b.status === "requested" || b.status === "approved") && (
            <Panel title={b.status === "requested" ? "Decision" : "Awaiting guest payment"}>
              <div className="flex flex-wrap gap-2">
                {b.status === "requested" && <form action={approve}>{hid}<Submit tone="primary">Approve request</Submit></form>}
                <details><summary className="btn btn-ghost cursor-pointer list-none">Decline</summary>
                  <form action={decline} className="mt-2 space-y-2">{hid}<textarea className="input" name="reason" placeholder="Message to guest (optional)" aria-label="Reason" /><Submit tone="danger" small>Confirm decline</Submit></form></details>
              </div>
              {b.payment_due_at && <p className="mt-3 text-sm text-muted">Payment due by {new Date(b.payment_due_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles" })}</p>}
              {b.status === "approved" && <p className="mt-2 flex flex-wrap items-center gap-2 text-sm" data-testid="payment-email-status">Payment-link email to guest: {payEmail ? <EmailStatus status={payEmail.status} /> : <span className="text-amber-800">no email recorded</span>}{payEmail && payEmail.status !== "sent" && <span className="text-xs text-red-800">Send the guest their booking link yourself, or retry below.</span>}</p>}
            </Panel>
          )}
          {(b.status === "confirmed" || b.status === "in_progress") && (
            <Panel title={b.status === "confirmed" ? "Pickup" : "Return"}>
              <form action={markStatus} className="grid gap-3 sm:grid-cols-3">{hid}
                <input type="hidden" name="status" value={b.status === "confirmed" ? "in_progress" : "completed"} />
                <Field label="Odometer" name="odometer" type="number" defaultValue={b.status === "confirmed" ? b.start_odometer : b.end_odometer} />
                <Field label="Generator hours" name="generator" type="number" step="0.1" defaultValue={b.status === "confirmed" ? b.start_generator_hours : b.end_generator_hours} />
                <div className="flex items-end"><Submit tone="primary">{b.status === "confirmed" ? "Mark picked up" : "Mark returned"}</Submit></div>
              </form>
            </Panel>
          )}
          {miles != null && <Panel title="Trip usage"><p className="text-sm">Driven {miles} mi{b.included_miles_per_night != null && <> · included {b.included_miles_per_night * nights} mi · <strong>extra {extraMiles} mi = {usd(extraMiles * b.extra_mile_cents, { cents: true })}</strong></>}</p>{afterTripFees.length > 0 && <p className="mt-1 text-sm">If applicable: {afterTripFees.map((f) => `${f.name} ${f.calc === "percent" ? `${f.amount_cents / 100}%` : usd(f.amount_cents, { cents: true })}`).join(" · ")}</p>}<p className="mt-1 text-xs text-muted">Collect extra charges from the deposit below or record a manual payment.</p></Panel>}

          <Panel title="Payments">
            <dl className="grid grid-cols-3 gap-3 text-sm"><div><dt className="text-muted">Total</dt><dd className="font-semibold">{usd(b.total_cents, { cents: true })}</dd></div><div><dt className="text-muted">Paid</dt><dd className="font-semibold">{usd(paid, { cents: true })}</dd></div><div><dt className="text-muted">Balance</dt><dd className="font-semibold">{usd(balance, { cents: true })}</dd></div></dl>
            <ul className="mt-4 divide-y divide-sand-100">
              {payments.map((p) => (
                <li key={p.id} className="py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{paymentLabel(p.purpose)} · {p.provider}</span><span className="flex items-center gap-2">{usd(p.amount_cents, { cents: true })}<StatusBadge status={p.status} /></span></div>
                  {p.refunded_cents > 0 && <p className="text-xs text-muted">Refunded {usd(p.refunded_cents, { cents: true })}</p>}
                  {p.note && <p className="text-xs text-muted">{p.note}</p>}
                  {["succeeded", "partially_refunded"].includes(p.status) && p.provider !== "cash" && (
                    <details className="mt-2"><summary className="cursor-pointer text-xs text-sunset-700">Refund…</summary>
                      <form action={refund} className="mt-2 flex flex-wrap gap-2">{hid}<input type="hidden" name="paymentId" value={p.id} />
                        <input className="input !w-32" name="amount" placeholder="$" inputMode="decimal" defaultValue={dollars((p.captured_cents ?? p.amount_cents) - p.refunded_cents)} aria-label="Refund amount" />
                        <input className="input !w-48" name="reason" placeholder="Reason" aria-label="Reason" /><Submit small tone="danger">Refund</Submit></form></details>
                  )}
                  {p.status === "authorized" && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <form action={deposit}>{hid}<input type="hidden" name="paymentId" value={p.id} /><input type="hidden" name="op" value="release" /><Submit small tone="ghost">Release hold</Submit></form>
                      <form action={deposit} className="flex gap-2">{hid}<input type="hidden" name="paymentId" value={p.id} /><input className="input !w-28" name="amount" placeholder="$ keep" inputMode="decimal" aria-label="Amount to capture" /><Submit small tone="danger">Capture</Submit></form>
                      {p.authorization_expires_at && <span className="self-center text-xs text-muted">Hold expires {fmtDay(p.authorization_expires_at)}</span>}
                    </div>
                  )}
                </li>
              ))}
              {payments.length === 0 && <li className="py-2 text-sm text-muted">No payments yet.</li>}
            </ul>
            <details className="mt-3"><summary className="cursor-pointer text-sm font-medium text-forest-800">Record cash / check / Zelle payment</summary>
              <form action={manualPayment} className="mt-3 grid gap-2 sm:grid-cols-4">{hid}
                <input className="input" name="amount" placeholder="Amount $" inputMode="decimal" aria-label="Amount" />
                <select className="input" name="method" aria-label="Method"><option value="zelle">Zelle</option><option value="cash">Cash</option><option value="check">Check</option><option value="other">Other</option></select>
                <input className="input" name="note" placeholder="Note" aria-label="Note" /><Submit small>Record</Submit></form></details>
          </Panel>

          <Panel title="Agreement & documents">
            <p className="text-sm">{agreement ? <>Agreement: <StatusBadge status={agreement.status} /> {agreement.signed_at && `by ${agreement.signer_name} on ${fmtDay(agreement.signed_at)}`} <a className="ml-2 underline" href={`/api/agreements/${agreement.id}/pdf`}>PDF</a></> : "Agreement not generated yet (created when the guest opens it after confirmation)."}</p>
            <ul className="mt-3 space-y-2">{docs.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sand-100 px-3 py-2 text-sm">
                <a className="underline" href={`/api/files/${d.id}`} target="_blank" rel="noopener">{d.kind.replace("_", " ")} · {d.filename}</a>
                <span className="flex items-center gap-2"><StatusBadge status={d.status} />
                  {d.status === "submitted" && <><form action={reviewDocument}>{hid}<input type="hidden" name="docId" value={d.id} /><input type="hidden" name="status" value="approved" /><Submit small tone="ghost">Approve</Submit></form>
                  <form action={reviewDocument}>{hid}<input type="hidden" name="docId" value={d.id} /><input type="hidden" name="status" value="rejected" /><Submit small tone="ghost">Reject</Submit></form></>}</span>
              </li>))}{docs.length === 0 && <li className="text-sm text-muted">No documents uploaded.</li>}</ul>
          </Panel>

          {openForChanges && (
            <Panel title="Charges & add-ons">
              <p className="text-sm text-muted">Add an add-on, an extra charge or a credit at any time before the trip ends. The guest sees it on their trip page and it is added to the balance due at pickup.</p>
              {lines.some((l) => l.added) && <ul className="mt-3 divide-y divide-sand-200 text-sm">{lines.filter((l) => l.added).map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3 py-2"><span>{l.label}{l.detail && <span className="block text-xs text-muted">{l.detail}</span>}</span>
                  <span className="flex items-center gap-3"><span className="tabular-nums">{usd(l.amountCents, { cents: true })}</span>
                    <form action={removeCharge}>{hid}<input type="hidden" name="lineId" value={l.id} /><input type="hidden" name="notify" value={b.customer_id ? "on" : ""} /><button className="text-xs font-medium text-red-700 underline">Remove</button></form></span></li>))}</ul>}
              <form action={addCharge} className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="add-charge">{hid}
                <div className="sm:col-span-2"><label className="label" htmlFor="addon">Add-on</label><select className="input" id="addon" name="addon" defaultValue=""><option value="">Custom charge (enter a name below)</option>{addOns.map((x) => <option key={x.id} value={x.id}>{x.name} · {usd(x.amount_cents, { cents: true })}{x.calc === "per_night" ? " / night" : x.calc === "per_unit" ? " each" : ""}</option>)}</select></div>
                <Field label="Name (custom charge)" name="label" placeholder="e.g. Extra generator service" />
                <Field label="Amount ($)" name="amount" type="number" step="0.01" hint="Leave blank to use the add-on's price" />
                <Field label="Quantity" name="qty" type="number" defaultValue={1} />
                <div className="flex flex-col justify-end gap-1"><Check name="credit" label="This is a credit / discount" />{notify}</div>
                <div className="sm:col-span-2"><Submit>Add to booking</Submit></div>
              </form>
            </Panel>
          )}
          {openForChanges && (
            <Panel title="Modify booking">
              <form action={modifyDates} className="grid gap-3 sm:grid-cols-2" data-testid="modify-booking">{hid}
                <Field label="Pickup" name="start" type="date" defaultValue={b.start_date} /><Field label="Return" name="end" type="date" defaultValue={b.end_date} />
                <Field label="Pets" name="pet_count" type="number" defaultValue={b.pet_count ?? 0} /><Field label="Travelers" name="guests" type="number" defaultValue={b.guests ?? ""} />
                <div className="sm:col-span-2"><Check name="reprice" label="Recalculate the price at current rates (your added charges are kept)" defaultChecked={!(b.quote as { manual?: boolean } | null)?.manual} /></div>
                <Field label="Or set a new total ($)" name="total" type="number" step="0.01" hint="Optional. Overrides the price; shown to the guest as an owner adjustment" />
                <div className="flex flex-col justify-end gap-2">{notify}<Submit>Save changes</Submit></div>
              </form>
              {agreement?.status === "signed" && <p className="mt-3 text-xs text-amber-800">The guest already signed the rental agreement with the original price. The change is recorded in the booking history and shown on their trip page.</p>}
              {["requested", "approved", "confirmed"].includes(b.status) && (
              <details className="mt-4"><summary className="cursor-pointer text-sm text-red-700">Cancel booking…</summary>
                <form action={cancel} className="mt-2 space-y-2">{hid}
                  {paid > 0 && <p className="text-xs text-muted">Policy suggests refunding {usd(refundHint.refundCents, { cents: true })}{refundHint.tier ? ` (${bpsToPct(refundHint.tier.refundBps)})` : ""} of {usd(paid, { cents: true })}. Refunds are issued separately from the payment list after cancelling.</p>}
                  <textarea className="input" name="reason" placeholder="Reason / message to guest" aria-label="Reason" /><Submit tone="danger" small>Cancel booking</Submit></form></details>
              )}
            </Panel>
          )}
        </div>
        <div className="space-y-6">
          <Panel title="Guest">
            {b.customer_id ? (
              <div className="text-sm"><Link className="font-semibold underline" href={`/admin/customers/${b.customer_id}`}>{b.name}</Link>{prior && prior.n > 0 && <span className="ml-2 rounded-full bg-gold-400/30 px-2 py-0.5 text-xs font-semibold">Returning guest</span>}
                <p className="mt-1"><a className="underline" href={`mailto:${b.email}`}>{b.email}</a></p>{b.phone && <p><a className="underline" href={`tel:${b.phone}`}>{b.phone}</a></p>}
                <p className="mt-2 text-muted">{b.guests ?? "?"} guests{b.pets ? ` · ${b.pet_count || 1} pet${(b.pet_count || 1) > 1 ? "s" : ""}` : ""}</p>
                {b.customer_message && <p className="mt-2 rounded-lg bg-sand-100 p-3">“{b.customer_message}”</p>}
              </div>) : <p className="text-sm text-muted">No linked customer account.</p>}
          </Panel>
          <Panel title="Quote">
            <table className="w-full text-sm"><tbody>{lines.map((l, i) => <tr key={i}><td className="py-0.5">{l.label}{l.detail && <span className="block text-xs text-muted">{l.detail}</span>}</td><td className="text-right align-top tabular-nums">{usd(l.amountCents, { cents: true })}</td></tr>)}</tbody></table>
            <p className="mt-2 text-xs text-muted">Deposit {usd(b.deposit_cents)} · reservation payment {usd(b.reservation_payment_cents, { cents: true })}{b.balance_due_date ? ` · balance due ${prettyDate(b.balance_due_date)}` : ""}{b.external_ref ? ` · ext ref ${b.external_ref}` : ""}</p>
          </Panel>
          <Panel title="Private notes">
            <form action={saveNotes} className="space-y-2">{hid}<textarea className="input" name="notes" rows={4} defaultValue={b.internal_notes ?? ""} aria-label="Notes" /><Submit small>Save notes</Submit></form>
          </Panel>
          <Panel title="Emails"><EmailList rows={emails} back={`/admin/bookings/${b.id}`} /></Panel>
          <Panel title="History">
            <ol className="space-y-2 text-sm">{events.map((e, i) => <li key={i}><span className="font-medium capitalize">{e.type.replace(/_/g, " ")}</span>{e.message && <span className="text-muted"> — {e.message}</span>}<span className="block text-xs text-muted">{new Date(e.created_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles" })}</span></li>)}</ol>
          </Panel>
        </div>
      </div>
    </AdminPage>
  );
}
