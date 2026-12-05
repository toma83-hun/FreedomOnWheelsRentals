/* Shared customer-facing payment schedule and cancellation terms. Used before the request, before payment and on
 * the trip page, so the guest always sees the same amounts and the same rules the refund estimate uses. */
import { describeCancellationTiers } from "@/lib/pricing";

type Fmt = (cents: number) => string;

export function PaymentSchedule({ fmt, totalCents, reservationCents, balanceCents, balanceDue, payInFull, depositText, className = "" }: {
  fmt: Fmt; totalCents: number; reservationCents: number; balanceCents: number; balanceDue: string | null; payInFull: boolean; depositText: string; className?: string;
}) {
  return (
    <dl className={`space-y-1.5 rounded-xl bg-sand-100 p-3 text-xs text-forest-900 ${className}`} data-testid="payment-schedule">
      <div className="flex justify-between gap-3"><dt>Rental total</dt><dd className="tabular-nums font-semibold">{fmt(totalCents)}</dd></div>
      <div className="flex justify-between gap-3"><dt>Due now (nothing is charged to send a request)</dt><dd className="tabular-nums">$0</dd></div>
      <div className="flex justify-between gap-3"><dt>{payInFull ? "Due once the owner approves (rental payment in full)" : "Due once the owner approves (reservation payment)"}</dt><dd className="tabular-nums">{fmt(reservationCents)}</dd></div>
      {!payInFull && <div className="flex justify-between gap-3"><dt>Remaining balance, due {balanceDue ?? "before pickup"}</dt><dd className="tabular-nums">{fmt(balanceCents)}</dd></div>}
      <div className="flex justify-between gap-3"><dt>Refundable security deposit (separate from the rental total)</dt><dd className="tabular-nums">{depositText}</dd></div>
    </dl>
  );
}

export function CancellationTerms({ tiers, text, approved, compact = false }: { tiers: { daysBefore: number; refundBps: number }[]; text: string; approved: boolean; compact?: boolean }) {
  const lines = describeCancellationTiers(tiers);
  return (
    <div className={compact ? "text-xs" : "text-sm"} data-testid="cancellation-terms">
      <p className="font-semibold text-forest-900">Cancellation terms{!approved && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">Draft, not yet approved</span>}</p>
      {approved ? (
        <>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
          {text && <p className="mt-1 whitespace-pre-line text-muted">{text}</p>}
        </>
      ) : (
        <p className="mt-1 text-muted">The owner has not approved the cancellation policy yet. Until it is approved, no refund amount is promised; the owner confirms any refund personally.</p>
      )}
    </div>
  );
}
