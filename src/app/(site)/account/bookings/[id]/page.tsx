import { notFound } from "next/navigation";
import { paymentLabel } from "@/lib/payment-labels";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { paidCents, type Booking } from "@/lib/booking";
import { listPayments, amountFor } from "@/lib/payments";
import { prettyDate, todayLA, diffDays, fmtDay } from "@/lib/dates";
import { usd, bpsToPct } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { cancellationRefund, depositLabel } from "@/lib/pricing";
import { CancellationTerms, PaymentSchedule } from "@/components/payment-terms";
import { AutoRefresh } from "@/components/auto-refresh";
import { Notice, StatusBadge } from "@/components/ui";
import { PayButton, CancelForm, UploadForm } from "../../client";
import { openAgreement } from "../../actions";

export const metadata = { title: "Booking", robots: { index: false } };

export default async function BookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/account/bookings/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const b = await one<Booking & { vname: string; vslug: string }>("SELECT b.*, v.name vname, v.slug vslug FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id WHERE b.id=$1", [id]);
  if (!b || b.customer_id !== user.id) notFound(); // never reveal other customers' bookings
  const [payments, paid, settings, agreement, docs, events] = await Promise.all([
    listPayments(id), paidCents(id), getSettings(),
    one<{ id: string; status: string; signed_at: string | null }>("SELECT id, status, signed_at FROM agreements WHERE booking_id=$1 AND status IN ('pending','signed')", [id]),
    q<{ id: string; kind: string; filename: string; status: string; created_at: string }>("SELECT id, kind, filename, status, created_at FROM documents WHERE booking_id=$1 AND user_id=$2 ORDER BY created_at DESC", [id, user.id]),
    q<{ type: string; message: string | null; created_at: string }>("SELECT type, message, created_at FROM booking_events WHERE booking_id=$1 AND type <> 'conflict' ORDER BY created_at", [id]),
  ]);
  const balance = Math.max(0, b.total_cents - paid);
  const depositDue = ["confirmed"].includes(b.status) && b.deposit_cents > 0 && settings.payment.depositMethod !== "manual" ? await amountFor(b, settings.payment.depositMethod === "authorization" ? "deposit_hold" : "deposit_charge") : 0;
  const daysOut = diffDays(todayLA(), b.start_date);
  const refundPreview = cancellationRefund(paid, daysOut, settings.booking.cancellationTiers);
  // "Being confirmed" only while a payment the guest just started is still unsettled (e.g. Stripe webhook not yet received).
  const paymentPending = b.status === "approved" && payments.some((p) => p.status === "pending" && ["reservation", "full"].includes(p.purpose));
  const lines = (b.quote?.lines ?? []) as { label: string; detail?: string; amountCents: number; kind: string }[];
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Link href="/account" className="text-sm text-forest-800 underline">← My trips</Link>
      <div className="mt-4 flex flex-wrap items-center gap-3"><h1 className="text-3xl font-semibold text-forest-900 sm:text-4xl">{b.vname}</h1><StatusBadge status={b.status} /></div>
      <p className="mt-1 text-muted">{prettyDate(b.start_date)} → {prettyDate(b.end_date)} · Ref {b.ref}</p>
      <div className="mt-4 space-y-2">
        {sp.requested && <Notice tone="success">Request sent! Your dates are held while we review it. We'll notify you as soon as it's approved.</Notice>}
        {sp.paid && (paymentPending
          ? <><Notice tone="info">Thank you. We are confirming your payment with the card processor; this page refreshes by itself for about a minute.</Notice><AutoRefresh seconds={4} maxTimes={15} /></>
          : <Notice tone="success">Payment received. {["confirmed", "in_progress"].includes(b.status) ? "Your booking is confirmed." : ""}</Notice>)}
        {sp.signed && <Notice tone="success">Agreement signed. A copy is available below.</Notice>}
        {sp.cancelled && <Notice tone="warn">Checkout was cancelled. No payment was taken.</Notice>}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          {/* Next step */}
          {b.status === "requested" && <section className="card p-6"><h2 className="text-xl font-semibold text-forest-900">Awaiting approval</h2><p className="mt-2 text-sm text-muted">Your dates are held until {b.hold_expires_at ? new Date(b.hold_expires_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" }) : "we respond"}. No payment is needed yet.</p></section>}
          {b.status === "approved" && (
            <section className="card border-2 border-sunset-500 p-6">
              <h2 className="text-xl font-semibold text-forest-900">Approved! Confirm with your reservation payment</h2>
              <p className="mt-2 text-sm text-muted">Pay {usd(b.reservation_payment_cents, { cents: true })} {b.payment_due_at ? `by ${new Date(b.payment_due_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" })}` : ""} to lock in your dates.</p>
              <PaymentSchedule className="mt-4" fmt={(c) => usd(c, { cents: true })} totalCents={b.total_cents} reservationCents={b.reservation_payment_cents} balanceCents={Math.max(0, b.total_cents - b.reservation_payment_cents)}
                balanceDue={b.balance_due_date ? prettyDate(b.balance_due_date) : null} payInFull={b.reservation_payment_cents >= b.total_cents} depositText={depositLabel(b.deposit_cents, settings.site.pricingConfirmed, (c) => usd(c))} />
              <div className="mt-4 rounded-xl border border-sand-200 p-3"><CancellationTerms compact tiers={settings.booking.cancellationTiers} text={settings.booking.cancellationPolicyText} approved={settings.booking.policiesApproved} /></div>
              <div className="mt-4"><PayButton bookingId={b.id} purpose="reservation" label={`Pay ${usd(b.reservation_payment_cents, { cents: true })} securely`} /></div>
            </section>
          )}
          {["confirmed", "in_progress"].includes(b.status) && (
            <section className="card p-6">
              <h2 className="text-xl font-semibold text-forest-900">Before your trip</h2>
              <ul className="mt-4 space-y-5">
                <li className="flex flex-wrap items-start justify-between gap-3">
                  <div><p className="font-medium">{balance > 0 ? "Pay remaining balance" : "✓ Rental paid in full"}</p>{balance > 0 && <p className="text-sm text-muted">{usd(balance, { cents: true })} due {b.balance_due_date ? prettyDate(b.balance_due_date) : "before pickup"}</p>}</div>
                  {balance > 0 && <PayButton bookingId={b.id} purpose="balance" label={`Pay ${usd(balance, { cents: true })}`} primary={false} />}
                </li>
                <li className="flex flex-wrap items-start justify-between gap-3">
                  <div><p className="font-medium">{agreement?.status === "signed" ? "✓ Rental agreement signed" : "Sign your rental agreement"}</p>{agreement?.signed_at && <p className="text-sm text-muted">Signed {fmtDay(agreement.signed_at)}</p>}</div>
                  {agreement?.status === "signed" ? <a className="btn btn-ghost" href={`/api/agreements/${agreement.id}/pdf`}>Download PDF</a> : <form action={openAgreement}><input type="hidden" name="bookingId" value={b.id} /><button className="btn btn-dark">Review & sign</button></form>}
                </li>
                {b.deposit_cents > 0 && (
                  <li className="flex flex-wrap items-start justify-between gap-3">
                    <div><p className="font-medium">Refundable security deposit · {usd(b.deposit_cents)}</p><p className="text-sm text-muted">{settings.payment.depositMethod === "authorization" ? `A temporary card hold placed about ${settings.payment.depositCollectDaysBefore} day(s) before pickup — card holds expire after about 7 days, so it can't be placed earlier.` : settings.payment.depositMethod === "charge_and_refund" ? "Charged before pickup and refunded after the return inspection." : "Collected at pickup."}</p></div>
                    {depositDue > 0 && daysOut <= settings.payment.depositCollectDaysBefore && <PayButton bookingId={b.id} purpose={settings.payment.depositMethod === "authorization" ? "deposit_hold" : "deposit_charge"} label="Authorize deposit" primary={false} />}
                  </li>
                )}
              </ul>
            </section>
          )}
          {["confirmed", "approved", "in_progress", "requested"].includes(b.status) && (settings.booking.requireDriversLicense || settings.booking.requireInsuranceProof) && (
            <section className="card p-6">
              <h2 className="text-xl font-semibold text-forest-900">Documents</h2>
              <p className="mt-1 text-sm text-muted">Required: {[settings.booking.requireDriversLicense && "driver's license for each driver", settings.booking.requireInsuranceProof && "proof of insurance"].filter(Boolean).join(", ")}.</p>
              {settings.booking.requireInsuranceProof && settings.booking.insuranceRequirementText && <p className="mt-2 text-sm">{settings.booking.insuranceRequirementText}</p>}
              {docs.length > 0 && <ul className="my-4 space-y-2 text-sm">{docs.map((d) => <li key={d.id} className="flex justify-between rounded-lg bg-sand-100 px-3 py-2"><span>{d.kind.replace("_", " ")} · {d.filename}</span><StatusBadge status={d.status} /></li>)}</ul>}
              <div className="mt-4"><UploadForm bookingId={b.id} /></div>
            </section>
          )}
          <section className="card p-6">
            <h2 className="text-xl font-semibold text-forest-900">Timeline</h2>
            <ol className="mt-4 space-y-3 border-l-2 border-sand-200 pl-5 text-sm">{events.map((e, i) => <li key={i}><p className="font-medium capitalize">{e.type.replace(/_/g, " ")}</p>{e.message && <p className="text-muted">{e.message}</p>}<p className="text-xs text-muted">{new Date(e.created_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles" })}</p></li>)}</ol>
          </section>
          {["requested", "approved", "confirmed"].includes(b.status) && (
            <section className="card p-6">
              <h2 className="text-lg font-semibold text-forest-900">Need to cancel?</h2>
              {paid > 0 && !settings.booking.policiesApproved && <p className="mt-1 text-sm text-muted">The cancellation policy has not been approved yet, so no refund estimate is shown. The owner will confirm any refund of the {usd(paid, { cents: true })} you paid.</p>}
              {paid > 0 && settings.booking.policiesApproved && <p className="mt-1 text-sm text-muted">Under the cancellation terms below, cancelling today ({daysOut} days before pickup) would refund about {usd(refundPreview.refundCents, { cents: true })}{refundPreview.tier ? ` (${bpsToPct(refundPreview.tier.refundBps)})` : ""} of {usd(paid, { cents: true })} paid. The owner confirms the final amount.</p>}
              <div className="mt-3 rounded-xl border border-sand-200 p-3"><CancellationTerms compact tiers={settings.booking.cancellationTiers} text={settings.booking.cancellationPolicyText} approved={settings.booking.policiesApproved} /></div>
              <div className="mt-3"><CancelForm bookingId={b.id} /></div>
            </section>
          )}
        </div>
        <aside className="space-y-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold text-forest-900">Price breakdown</h2>
            <table className="mt-3 w-full text-sm"><tbody>{lines.map((l, i) => <tr key={i} className={l.kind === "discount" ? "text-emerald-700" : ""}><th scope="row" className="py-1 text-left font-normal">{l.label}{l.detail && <span className="block text-xs text-muted">{l.detail}</span>}</th><td className="py-1 text-right align-top tabular-nums">{usd(l.amountCents, { cents: true })}</td></tr>)}</tbody>
              <tfoot><tr className="border-t font-semibold"><th className="pt-2 text-left">Total</th><td className="pt-2 text-right">{usd(b.total_cents, { cents: true })}</td></tr><tr><th className="text-left font-normal text-muted">Paid</th><td className="text-right text-muted">{usd(paid, { cents: true })}</td></tr><tr><th className="text-left font-normal">Balance</th><td className="text-right">{usd(balance, { cents: true })}</td></tr></tfoot></table>
          </section>
          {payments.length > 0 && (
            <section className="card p-6"><h2 className="text-lg font-semibold text-forest-900">Payment history</h2>
              <ul className="mt-3 space-y-2 text-sm">{payments.filter((p) => p.status !== "expired").map((p) => <li key={p.id} className="flex items-center justify-between gap-2"><span>{paymentLabel(p.purpose)}<span className="block text-xs text-muted">{p.paid_at ? fmtDay(p.paid_at) : ""}</span></span><span className="text-right">{usd(p.amount_cents, { cents: true })}<span className="block"><StatusBadge status={p.status} /></span></span></li>)}</ul>
            </section>
          )}
          <section className="card p-6 text-sm"><h2 className="text-lg font-semibold text-forest-900">Questions?</h2><p className="mt-2 text-muted">We're here to help with your trip.</p><Link className="btn btn-ghost mt-3" href="/contact">Contact us</Link></section>
        </aside>
      </div>
    </div>
  );
}
