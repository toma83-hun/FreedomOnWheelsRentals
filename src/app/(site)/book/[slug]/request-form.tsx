"use client";
import { useActionState } from "react";
import Link from "next/link";
import { submitRequest } from "./actions";

export function RequestForm(props: { vehicleId: string; expectedTotalCents: number; start: string; end: string; pets: boolean; extras: { id: string; qty: number }[]; promo: string; user: { name: string; phone: string }; holdHours: number; autoConfirm: boolean }) {
  const [s, action, pending] = useActionState(submitRequest, null);
  return (
    <form action={action} className="card space-y-5 p-6">
      <input type="hidden" name="vehicleId" value={props.vehicleId} />
      <input type="hidden" name="start" value={props.start} />
      <input type="hidden" name="expectedTotal" value={props.expectedTotalCents} />
      <input type="hidden" name="end" value={props.end} />
      <input type="hidden" name="promo" value={props.promo} />
      <input type="hidden" name="pets" value={props.pets ? "1" : ""} />
      <input type="hidden" name="extras" value={JSON.stringify(props.extras)} />
      <p className="text-sm text-forest-900">Requesting as <strong>{props.user.name}</strong></p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="guests">Number of travelers</label><input className="input" id="guests" name="guests" type="number" min={1} max={12} defaultValue={2} required /></div>
        <div><label className="label" htmlFor="phone">Mobile phone</label><input className="input" id="phone" name="phone" type="tel" defaultValue={props.user.phone} autoComplete="tel" required /></div>
      </div>
      <div><label className="label" htmlFor="message">Trip details <span className="font-normal text-muted">(optional)</span></label><textarea className="input min-h-28" id="message" name="message" placeholder="Where are you headed? Any questions for us?" /></div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="policies" required className="mt-0.5 h-5 w-5 accent-forest-800" /><span>I've read the <Link href="/policies" target="_blank" className="underline">rental policies</Link> and understand I'll need to sign a rental agreement before pickup.</span></label>
      {s?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}</p>}
      <button className="btn btn-primary w-full text-base" disabled={pending}>{pending ? "Sending request…" : props.autoConfirm ? "Reserve these dates" : "Send reservation request"}</button>
      <p className="text-center text-xs text-muted">No payment now. Your dates are held for {props.holdHours} hours while we review your request.</p>
    </form>
  );
}
