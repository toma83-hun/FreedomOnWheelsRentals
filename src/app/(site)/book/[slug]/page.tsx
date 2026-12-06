import { notFound } from "next/navigation";
import Link from "next/link";
import { getUser } from "@/lib/auth";
import { buildQuote, getVehicleBySlug, liveBookingBlockers } from "@/lib/booking";
import { getSettings } from "@/lib/settings";
import { prettyDate } from "@/lib/dates";
import { usd } from "@/lib/money";
import { RequestForm } from "./request-form";
import { depositLabel } from "@/lib/pricing";
import { CancellationTerms, PaymentSchedule } from "@/components/payment-terms";

export const metadata = { title: "Request to book", robots: { index: false } };

function parseExtras(s?: string) {
  return (s ?? "").split(",").filter(Boolean).map((p) => { const [id, qty] = p.split(":"); return { id, qty: Number(qty) || 1 }; }).filter((x) => /^[0-9a-f-]{36}$/.test(x.id)).slice(0, 20);
}

export default async function Book({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString();
  const user = await getUser(); // guests can book without an account (one is created from their email)
  const signInHref = `/login?next=${encodeURIComponent(`/book/${slug}?${qs}`)}`;
  const v = await getVehicleBySlug(slug);
  if (!v || !v.is_active) notFound();
  const s = await getSettings();
  const extras = parseExtras(sp.extras);
  const blocked = (await liveBookingBlockers(v)).length > 0;
  const petCount = Math.max(0, Math.min(10, parseInt(sp.pets ?? "0", 10) || 0));
  const quote = await buildQuote(v, { start: sp.start ?? "", end: sp.end ?? "", pets: petCount > 0, petCount, extras, promoCode: null }, user?.id);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Link href={`/rvs/${slug}`} className="text-sm text-forest-800 underline">← Back to {v.name}</Link>
      <h1 className="mt-4 text-4xl font-semibold text-forest-900">Request to book</h1>
      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div>
          {blocked ? (
            <div className="card p-6"><p className="font-semibold text-forest-900">Online booking for this RV opens soon.</p><p className="mt-2 text-sm text-muted">We're finalizing pricing and policies. Send us your dates and we'll get back to you.</p><Link className="btn btn-primary mt-4" href="/contact">Contact us</Link></div>
          ) : !quote.ok ? (
            <div className="card p-6"><p className="font-semibold text-red-800">We can't create a request for these dates:</p><ul className="mt-2 list-disc pl-5 text-sm text-red-800">{quote.errors.map((e) => <li key={e}>{e}</li>)}</ul><Link className="btn btn-ghost mt-4" href={`/rvs/${slug}#book`}>Choose different dates</Link></div>
          ) : (
            <RequestForm vehicleId={v.id} expectedTotalCents={quote.totalCents} start={quote.start} end={quote.end} pets={petCount} extras={extras} promo="" user={user ? { name: user.name, phone: user.phone ?? "" } : null} signInHref={signInHref}
              holdHours={s.booking.holdHours} autoConfirm={s.booking.autoConfirm} />
          )}
        </div>
        <aside className="card h-fit p-6">
          <h2 className="text-xl font-semibold text-forest-900">{v.year} {v.name}</h2>
          {quote.nights > 0 && <p className="mt-1 text-sm text-muted">{prettyDate(quote.start)} → {prettyDate(quote.end)} · {quote.nights} nights</p>}
          <table className="mt-4 w-full text-sm"><tbody>
            {quote.lines.map((l, i) => <tr key={i} className={l.kind === "discount" ? "text-emerald-700" : ""}><th scope="row" className="py-1 text-left font-normal">{l.label}{l.detail && <span className="block text-xs text-muted">{l.detail}</span>}</th><td className="py-1 text-right align-top tabular-nums">{usd(l.amountCents, { cents: true })}</td></tr>)}
          </tbody><tfoot><tr className="border-t border-sand-200 font-semibold"><th className="pt-2 text-left">Total</th><td className="pt-2 text-right tabular-nums">{usd(quote.totalCents, { cents: true })}</td></tr></tfoot></table>
          {quote.ok && <PaymentSchedule className="mt-4" fmt={(c) => usd(c, { cents: true })} totalCents={quote.totalCents} reservationCents={quote.reservationPaymentCents} balanceCents={quote.balanceCents}
            balanceDue={quote.balanceDueDate ? prettyDate(quote.balanceDueDate) : null} payInFull={quote.payInFull} depositText={depositLabel(quote.depositCents, s.site.pricingConfirmed, (c) => usd(c))} />}
          {!s.site.pricingConfirmed && <p className="mt-2 text-xs text-amber-800">Preview pricing: rates are not yet confirmed by the owner.</p>}
          <div className="mt-4 border-t border-sand-200 pt-4"><CancellationTerms compact tiers={s.booking.cancellationTiers} text={s.booking.cancellationPolicyText} approved={s.booking.policiesApproved} /></div>
        </aside>
      </div>
    </div>
  );
}
