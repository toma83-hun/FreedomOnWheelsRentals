"use client";
import { useActionState } from "react";
import Link from "next/link";
import { submitRequest, type RequestState } from "./actions";

export function RequestForm(props: { vehicleId: string; expectedTotalCents: number; start: string; end: string; pets: number; extras: { id: string; qty: number }[]; promo: string; user: { name: string; phone: string } | null; signInHref: string; holdHours: number; autoConfirm: boolean }) {
  const [s, action, pending] = useActionState<RequestState, FormData>(submitRequest, null);
  if (s?.sent) {
    return (
      <div className="card space-y-3 p-6" role="status" data-testid="request-sent">
        <h2 className="text-2xl font-semibold text-forest-900">{s.sent.approved ? "Your dates are approved" : "Request sent"}</h2>
        <p className="text-forest-900">Reference <strong>{s.sent.ref}</strong>. {s.sent.approved ? "Please complete your reservation payment to confirm." : `Your dates are on hold for ${props.holdHours} hours while we review your request.`}</p>
        <p className="text-sm text-forest-900">We emailed a sign-in link to <strong>{s.sent.email}</strong>. Use it to see your trip, pay and sign the rental agreement. No password needed.</p>
        <p className="text-xs text-muted">Didn't get it? Check your spam folder, or <Link href="/reset" className="underline">email me a new link</Link>.</p>
      </div>
    );
  }
  return (
    <form action={action} className="card space-y-5 p-6">
      <input type="hidden" name="vehicleId" value={props.vehicleId} />
      <input type="hidden" name="start" value={props.start} />
      <input type="hidden" name="expectedTotal" value={props.expectedTotalCents} />
      <input type="hidden" name="end" value={props.end} />
      <input type="hidden" name="promo" value={props.promo} />
      <input type="hidden" name="pets" value={String(props.pets)} />
      <input type="hidden" name="extras" value={JSON.stringify(props.extras)} />
      {props.user ? (
        <p className="text-sm text-forest-900">Requesting as <strong>{props.user.name}</strong></p>
      ) : (
        <>
          <p className="text-sm text-forest-900">No account needed. We&apos;ll email you a link to your trip. <Link href={props.signInHref} className="whitespace-nowrap underline">Already have an account? Sign in</Link></p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="name">Full name</label><input className="input" id="name" name="name" autoComplete="name" minLength={2} maxLength={120} required /></div>
            <div><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" autoComplete="email" maxLength={200} required /></div>
          </div>
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="guests">Number of travelers</label><input className="input" id="guests" name="guests" type="number" min={1} max={12} defaultValue={2} required /></div>
        <div><label className="label" htmlFor="phone">Mobile phone</label><input className="input" id="phone" name="phone" type="tel" defaultValue={props.user?.phone ?? ""} autoComplete="tel" required /></div>
      </div>
      <div><label className="label" htmlFor="message">Trip details <span className="font-normal text-muted">(optional)</span></label><textarea className="input min-h-28" id="message" name="message" placeholder="Where are you headed? Any questions for us?" /></div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="policies" required className="mt-0.5 h-5 w-5 accent-forest-800" /><span>I&apos;ve read the <Link href="/policies" target="_blank" className="underline">rental policies</Link>{!props.user && <> and <Link href="/privacy" target="_blank" className="underline">privacy policy</Link></>} and understand I&apos;ll need to sign a rental agreement before pickup.</span></label>
      {s?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}{s.signIn && <> <Link href={props.signInHref} className="font-semibold underline">Sign in</Link></>}</p>}
      <button className="btn btn-primary w-full text-base" disabled={pending}>{pending ? "Sending request…" : props.autoConfirm ? "Reserve these dates" : "Send reservation request"}</button>
      <p className="text-center text-xs text-muted">No payment now. Your dates are held for {props.holdHours} hours while we review your request.</p>
    </form>
  );
}
