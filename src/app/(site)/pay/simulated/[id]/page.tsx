import { notFound } from "next/navigation";
import { paymentLabel } from "@/lib/payment-labels";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { usd } from "@/lib/money";
import { paymentsMode } from "@/lib/payments";
import { simulatePay } from "../../../account/actions";

export const metadata = { title: "Test checkout", robots: { index: false } };

/** Development-only stand-in for Stripe Checkout. Disabled when PAYMENTS_MODE=stripe or SITE_MODE=live. */
export default async function SimulatedCheckout({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (paymentsMode() !== "simulated" || process.env.SITE_MODE === "live") notFound();
  const p = await one<{ id: string; amount_cents: number; purpose: string; status: string; ref: string; customer_id: string }>(
    "SELECT p.id, p.amount_cents, p.purpose, p.status, b.ref, b.customer_id FROM payments p JOIN bookings b ON b.id=p.booking_id WHERE p.id=$1", [id]);
  if (!p || p.customer_id !== user.id) notFound();
  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="card p-8 text-center">
        <p className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">SIMULATED TEST CHECKOUT — no real money</p>
        <h1 className="mt-6 text-2xl font-semibold text-forest-900">{paymentLabel(p.purpose)} · {p.ref}</h1>
        <p className="mt-2 font-display text-4xl font-semibold">{usd(p.amount_cents, { cents: true })}</p>
        {p.status === "pending" ? (
          <form action={simulatePay} className="mt-8"><input type="hidden" name="paymentId" value={p.id} /><button className="btn btn-primary w-full">Simulate successful payment</button></form>
        ) : <p className="mt-6 text-sm text-muted">This payment is {p.status}.</p>}
        <p className="mt-4 text-xs text-muted">In production this step is Stripe's hosted checkout page.</p>
      </div>
    </div>
  );
}
