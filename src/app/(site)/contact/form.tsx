"use client";
import { useActionState, useState } from "react";
import { sendInquiry } from "./actions";

const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 32);

export function ContactForm({ rv, rvName, start, end }: { rv?: string; rvName?: string; start?: string; end?: string }) {
  const [state, action, pending] = useActionState(sendInquiry, null);
  const [token] = useState(newToken); // one token per form: a double click or resubmit can't create two inquiries
  const [flexible, setFlexible] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  if (state?.ok) return (
    <div className="card p-8" role="status" data-testid="inquiry-success">
      <h2 className="text-2xl font-semibold text-forest-900">Thanks, your message is on its way</h2>
      <p className="mt-2 text-muted">We'll reply personally by email, usually within one business day.</p>
      <p className="mt-3 text-sm text-muted">This is an inquiry, not a reservation: no dates are held and nothing has been charged.</p>
    </div>
  );
  return (
    <form action={action} className="card space-y-5 p-6 sm:p-8" noValidate={false}>
      <input type="hidden" name="token" value={token} />
      {rv && <input type="hidden" name="rv" value={rv} />}
      {rvName && <p className="rounded-xl bg-sand-100 px-4 py-2 text-sm text-forest-900">Asking about: <strong>{rvName}</strong></p>}
      <fieldset>
        <legend className="label">Preferred dates <span className="font-normal text-muted">(optional)</span></legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="text-sm text-muted" htmlFor="start">Pickup</label><input className="input" id="start" name="start" type="date" min={today} defaultValue={start} disabled={flexible} /></div>
          <div><label className="text-sm text-muted" htmlFor="end">Return</label><input className="input" id="end" name="end" type="date" min={today} defaultValue={end} disabled={flexible} /></div>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" name="flexible" className="h-5 w-5 accent-forest-800" checked={flexible} onChange={(e) => setFlexible(e.target.checked)} />My dates are flexible</label>
      </fieldset>
      <div className="grid gap-5 sm:grid-cols-2">
        <div><label className="label" htmlFor="name">Name</label><input className="input" id="name" name="name" required minLength={2} autoComplete="name" /></div>
        <div><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" required autoComplete="email" /></div>
      </div>
      <div><label className="label" htmlFor="phone">Phone <span className="font-normal text-muted">(optional)</span></label><input className="input" id="phone" name="phone" type="tel" autoComplete="tel" /></div>
      <div><label className="label" htmlFor="message">Message <span className="font-normal text-muted">(optional if you chose dates)</span></label><textarea className="input min-h-32" id="message" name="message" placeholder="Destination, number of travelers, questions…" /></div>
      <div className="hidden" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
      <button className="btn btn-primary" disabled={pending}>{pending ? "Sending…" : "Send inquiry"}</button>
      <p className="text-xs text-muted">Sending this doesn't reserve dates or charge anything.</p>
    </form>
  );
}
