"use client";
import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { login, register, verifyMfa, confirmMfaSetup, startMfaSetup, requestReset, completeReset, redeemSignInLink } from "@/app/(auth)/actions";

const Err = ({ e }: { e?: string }) => (e ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{e}</p> : null);

export function LoginForm({ next, notice }: { next?: string; notice?: string }) {
  const [s, a, p] = useActionState(login, null);
  return (
    <form action={a} className="space-y-4">
      <h1 className="text-3xl font-semibold text-forest-900">Welcome back</h1>
      {notice && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{notice}</p>}
      <input type="hidden" name="next" value={next ?? ""} />
      <div><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" autoComplete="email" required /></div>
      <div><label className="label" htmlFor="password">Password</label><input className="input" id="password" name="password" type="password" autoComplete="current-password" required /></div>
      <Err e={s?.error} />
      <button className="btn btn-primary w-full" disabled={p}>{p ? "Signing in…" : "Sign in"}</button>
      <div className="flex justify-between text-sm"><Link className="text-forest-800 underline" href="/reset">Forgot password or booked as a guest?</Link><Link className="text-forest-800 underline" href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Create account</Link></div>
    </form>
  );
}

export function RegisterForm({ next }: { next?: string }) {
  const [s, a, p] = useActionState(register, null);
  return (
    <form action={a} className="space-y-4">
      <h1 className="text-3xl font-semibold text-forest-900">Create your account</h1>
      <p className="text-sm text-muted">Manage reservations, payments and agreements in one place.</p>
      <input type="hidden" name="next" value={next ?? ""} />
      <div><label className="label" htmlFor="name">Full name</label><input className="input" id="name" name="name" autoComplete="name" required /></div>
      <div><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" autoComplete="email" required /></div>
      <div><label className="label" htmlFor="phone">Mobile phone</label><input className="input" id="phone" name="phone" type="tel" autoComplete="tel" /></div>
      <div><label className="label" htmlFor="password">Password</label><input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={10} required /><p className="mt-1 text-xs text-muted">At least 10 characters.</p></div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="terms" required className="mt-0.5 h-5 w-5 accent-forest-800" /><span>I agree to the <Link className="underline" href="/terms" target="_blank">terms</Link> and <Link className="underline" href="/privacy" target="_blank">privacy policy</Link>.</span></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="marketing" className="mt-0.5 h-5 w-5 accent-forest-800" /><span>Send me occasional travel ideas and offers (optional).</span></label>
      <Err e={s?.error} />
      <button className="btn btn-primary w-full" disabled={p}>{p ? "Creating…" : "Create account"}</button>
      <p className="text-center text-sm">Already have an account? <Link className="underline" href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Sign in</Link></p>
    </form>
  );
}

export function MfaForm({ next }: { next?: string }) {
  const [s, a, p] = useActionState(verifyMfa, null);
  return (
    <form action={a} className="space-y-4">
      <h1 className="text-3xl font-semibold text-forest-900">Two-step verification</h1>
      <p className="text-sm text-muted">Enter the 6-digit code from your authenticator app.</p>
      <input type="hidden" name="next" value={next ?? ""} />
      <input className="input text-center text-2xl tracking-[0.4em]" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus aria-label="Verification code" />
      <Err e={s?.error} />
      <button className="btn btn-primary w-full" disabled={p}>Verify</button>
    </form>
  );
}

export function MfaSetupForm() {
  const [setup, setSetup] = useState<{ qr?: string; secret?: string } | null>(null);
  const [s, a, p] = useActionState(confirmMfaSetup, null);
  useEffect(() => { startMfaSetup().then((r) => setSetup(r)); }, []);
  return (
    <form action={a} className="space-y-4">
      <h1 className="text-3xl font-semibold text-forest-900">Secure your owner account</h1>
      <p className="text-sm text-muted">Scan this QR code with an authenticator app (Google Authenticator, 1Password, Authy, Microsoft Authenticator), then enter the 6-digit code.</p>
      {setup?.qr ? <img src={setup.qr} alt="Authenticator QR code" width={220} height={220} className="mx-auto rounded-xl border border-sand-200" /> : <div className="mx-auto h-[220px] w-[220px] animate-pulse rounded-xl bg-sand-100" />}
      {setup?.secret && <p className="break-all text-center font-mono text-xs text-muted">Manual key: {setup.secret}</p>}
      <input className="input text-center text-2xl tracking-[0.4em]" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required aria-label="Verification code" />
      <Err e={s?.error} />
      <button className="btn btn-primary w-full" disabled={p}>Turn on two-step verification</button>
    </form>
  );
}

export function ResetRequestForm() {
  const [s, a, p] = useActionState(requestReset, null);
  if (s?.ok) return <div role="status"><h1 className="text-2xl font-semibold text-forest-900">Check your email</h1><p className="mt-2 text-sm text-muted">If an account exists for that address, we've emailed you a link. Guests who booked without a password get a one-time sign-in link.</p></div>;
  return (
    <form action={a} className="space-y-4">
      <h1 className="text-3xl font-semibold text-forest-900">Email me a link</h1>
      <p className="text-sm text-muted">Forgot your password, or booked without one? Enter your email and we'll send you a link.</p>
      <div><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" autoComplete="email" required /></div>
      <button className="btn btn-primary w-full" disabled={p}>Send link</button>
    </form>
  );
}

export function ResetCompleteForm({ token }: { token: string }) {
  const [s, a, p] = useActionState(completeReset, null);
  return (
    <form action={a} className="space-y-4">
      <h1 className="text-3xl font-semibold text-forest-900">Choose a new password</h1>
      <input type="hidden" name="token" value={token} />
      <div><label className="label" htmlFor="password">New password</label><input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={10} required /></div>
      <Err e={s?.error} />
      <button className="btn btn-primary w-full" disabled={p}>Save password</button>
    </form>
  );
}

export function SignInLinkForm({ token, next }: { token: string; next?: string }) {
  const [s, a, p] = useActionState(redeemSignInLink, null);
  return (
    <form action={a} className="space-y-4">
      <h1 className="text-3xl font-semibold text-forest-900">Sign in to your trips</h1>
      <input type="hidden" name="token" value={token} />
      {next && <input type="hidden" name="next" value={next} />}
      <div><label className="label" htmlFor="password">Create a password <span className="font-normal text-muted">(optional)</span></label><input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={10} /><p className="mt-1 text-xs text-muted">At least 10 characters. Skip it and we'll email you a link whenever you need to sign in.</p></div>
      <Err e={s?.error} />
      <button className="btn btn-primary w-full" disabled={p}>{p ? "Signing in…" : "Continue"}</button>
      {s?.error && <p className="text-center text-sm"><Link className="underline" href="/reset">Email me a new link</Link></p>}
    </form>
  );
}
