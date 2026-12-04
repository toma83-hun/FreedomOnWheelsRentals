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
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm text-muted">Signed in as {user.email}</p><h1 className="text-4xl font-semibold text-forest-900">Hi, {user.name.split(" ")[0]}</h1></div>
        <div className="flex gap-2">{user.role === "admin" && <Link href="/admin" className="btn btn-dark">Owner dashboard</Link>}<Link href="/logout" className="btn btn-ghost">Sign out</Link></div>
      </div>
      <section className="mt-10" aria-labelledby="up-h">
        <h2 id="up-h" className="text-2xl font-semibold text-forest-900">Your trips</h2>
        {upcoming.length === 0 ? (
          <div className="card mt-4 p-6"><p className="text-muted">No upcoming trips yet.</p><Link href="/rvs" className="btn btn-primary mt-4">Find your RV</Link></div>
        ) : (
          <ul className="mt-4 space-y-3">{upcoming.map((b) => (
            <li key={b.id}><Link href={`/account/bookings/${b.id}`} className="card flex flex-wrap items-center justify-between gap-3 p-5 transition hover:shadow-lg">
              <div><p className="font-semibold text-forest-900">{b.vname}</p><p className="text-sm text-muted">{prettyDate(b.start_date)} → {prettyDate(b.end_date)} · {b.ref}</p></div>
              <div className="flex items-center gap-3"><StatusBadge status={b.status} /><span className="font-semibold tabular-nums">{usd(b.total_cents)}</span></div>
            </Link></li>))}</ul>
        )}
        {past.length > 0 && (
          <details className="mt-6"><summary className="cursor-pointer text-sm font-medium text-forest-800">Past & cancelled ({past.length})</summary>
            <ul className="mt-3 space-y-2">{past.map((b) => <li key={b.id}><Link className="flex justify-between rounded-xl border border-sand-200 bg-white px-4 py-3 text-sm" href={`/account/bookings/${b.id}`}><span>{b.vname} · {prettyDate(b.start_date)}</span><StatusBadge status={b.status} /></Link></li>)}</ul>
          </details>
        )}
      </section>
      <div className="mt-12 grid gap-6 md:grid-cols-2">
        <section className="card p-6"><h2 className="text-xl font-semibold text-forest-900">Profile</h2><ProfileForm name={user.name} phone={user.phone ?? ""} marketing={user.marketing_consent} /></section>
        <section className="card space-y-6 p-6">
          <div><h2 className="text-xl font-semibold text-forest-900">Trip notifications</h2><p className="mt-1 text-sm text-muted">Get updates on this device. We'll always email you too.</p><div className="mt-3"><PushToggle vapid={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""} /></div></div>
          <div><h2 className="text-xl font-semibold text-forest-900">Your data</h2><p className="mt-1 text-sm text-muted">Download a copy of your data or delete your account.</p><a className="btn btn-ghost mt-3" href="/api/account/export">Download my data</a><DeleteAccountForm /></div>
        </section>
      </div>
    </div>
  );
}
