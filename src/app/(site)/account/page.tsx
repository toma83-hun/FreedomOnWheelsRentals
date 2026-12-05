import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { prettyDate } from "@/lib/dates";
import { usd } from "@/lib/money";
import { StatusBadge } from "@/components/ui";
import { ProfileForm, DeleteAccountForm, PushToggle } from "./client";

export const metadata = { title: "My trips", robots: { index: false } };

export default async function Account() {
  const user = await requireUser("/account");
  const bookings = await q<{ id: string; ref: string; status: string; start_date: string; end_date: string; total_cents: number; vname: string }>(
    "SELECT b.id, b.ref, b.status, b.start_date, b.end_date, b.total_cents, v.name vname FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id WHERE b.customer_id=$1 ORDER BY b.start_date DESC", [user.id]);
  const upcoming = bookings.filter((b) => ["requested", "approved", "confirmed", "in_progress"].includes(b.status));
  const past = bookings.filter((b) => !upcoming.includes(b));
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-forest-950 px-6 py-7 text-white sm:px-8">
        <div><p className="text-sm text-sand-300">{user.email}</p><h1 className="mt-1 text-3xl text-white sm:text-4xl">Hi, {user.name.split(" ")[0]}</h1></div>
        <div className="flex gap-2">{user.role === "admin" && <Link href="/admin" className="btn bg-white text-forest-900 hover:bg-sand-50">Owner dashboard</Link>}<Link href="/logout" className="btn border border-white/30 text-white hover:bg-white/10">Sign out</Link></div>
      </div>
      <section className="mt-8" aria-labelledby="up-h">
        <h2 id="up-h" className="text-2xl text-forest-950">Your trips</h2>
        {upcoming.length === 0 ? (
          <div className="card mt-4 flex flex-wrap items-center justify-between gap-4 p-6"><p className="text-muted">No upcoming trips yet. Pick your dates to see live availability.</p><Link href="/rvs" className="btn btn-primary">Find your RV</Link></div>
        ) : (
          <ul className="mt-4 space-y-3">{upcoming.map((b) => (
            <li key={b.id}><Link href={`/account/bookings/${b.id}`} className="card flex items-center gap-4 p-4 transition hover:shadow-[var(--shadow-lift)] sm:p-5">
              <span className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-sand-100 text-forest-950"><span className="text-[0.65rem] font-semibold uppercase tracking-wider text-sunset-700">{prettyDate(b.start_date, { month: "short" })}</span><span className="font-display text-2xl leading-none">{Number(b.start_date.slice(8, 10))}</span></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold text-forest-950">{b.vname}</span><span className="block text-sm text-muted">{prettyDate(b.start_date)} → {prettyDate(b.end_date)}</span><span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted"><StatusBadge status={b.status} />Ref {b.ref}</span></span>
              <span className="hidden font-semibold tabular-nums text-forest-950 sm:block">{usd(b.total_cents)}</span>
            </Link></li>))}</ul>
        )}
        {past.length > 0 && (
          <details className="mt-6"><summary className="cursor-pointer text-sm font-medium text-forest-800">Past & cancelled ({past.length})</summary>
            <ul className="mt-3 space-y-2">{past.map((b) => <li key={b.id}><Link className="flex justify-between rounded-xl border border-sand-200 bg-white px-4 py-3 text-sm" href={`/account/bookings/${b.id}`}><span>{b.vname} · {prettyDate(b.start_date)}</span><StatusBadge status={b.status} /></Link></li>)}</ul>
          </details>
        )}
      </section>
      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <section className="card p-6"><h2 className="text-xl font-semibold text-forest-900">Profile</h2><ProfileForm name={user.name} phone={user.phone ?? ""} marketing={user.marketing_consent} /></section>
        <section className="card space-y-6 p-6">
          <div><h2 className="text-xl font-semibold text-forest-900">Trip notifications</h2><p className="mt-1 text-sm text-muted">Get updates on this device. We'll always email you too.</p><div className="mt-3"><PushToggle vapid={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""} /></div></div>
          <div><h2 className="text-xl font-semibold text-forest-900">Your data</h2><p className="mt-1 text-sm text-muted">Download a copy of your data or delete your account.</p><a className="btn btn-ghost mt-3" href="/api/account/export">Download my data</a><DeleteAccountForm /></div>
        </section>
      </div>
    </div>
  );
}
