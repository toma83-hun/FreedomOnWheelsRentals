"use client";
import { useActionState } from "react";
import { sendInquiry } from "./actions";

export function ContactForm() {
  const [state, action, pending] = useActionState(sendInquiry, null);
  if (state?.ok) return <div className="card p-8" role="status"><h2 className="text-2xl font-semibold text-forest-900">Thank you!</h2><p className="mt-2 text-muted">Your message has been sent. We'll reply as soon as we can.</p></div>;
  return (
    <form action={action} className="card space-y-5 p-6 sm:p-8">
      <div className="grid gap-5 sm:grid-cols-2">
        <div><label className="label" htmlFor="name">Name</label><input className="input" id="name" name="name" required autoComplete="name" /></div>
        <div><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" required autoComplete="email" /></div>
      </div>
      <div><label className="label" htmlFor="phone">Phone <span className="font-normal text-muted">(optional)</span></label><input className="input" id="phone" name="phone" type="tel" autoComplete="tel" /></div>
      <div><label className="label" htmlFor="message">Message</label><textarea className="input min-h-36" id="message" name="message" required placeholder="Your dates, destination, number of travelers, questions…" /></div>
      <div className="hidden" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <button className="btn btn-primary" disabled={pending}>{pending ? "Sending…" : "Send message"}</button>
    </form>
  );
}
