import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { addDays, prettyDate, todayLA } from "@/lib/dates";
import { usd } from "@/lib/money";
import { financeSummary, funnel, periodFor, utilization } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { paymentsMode } from "@/lib/payments";
import { StatusBadge } from "@/components/ui";
import { AdminPage, Panel, Stat, Submit } from "./_ui";
import { approve, decline } from "./bookings/actions";

export const metadata = { title: "Today" };

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const today = todayLA();
  const p30 = periodFor("30d");
  const [settings, requests, upcoming, fin, util, fn, conflicts, newInq, tpl] = await Promise.all([
    getSettings(),
    q<{ id: string; ref: string; start_date: string; end_date: string; total_cents: number; status: string; name: string | null; vname: string; hold_expires_at: string; customer_message: string | null; guests: number | null; pets: boolean }>(
      "SELECT b.id, b.ref, b.start_date, b.end_date, b.total_cents, b.status, u.name, v.name vname, b.hold_expires_at, b.customer_message, b.guests, b.pets FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id LEFT JOIN users u ON u.id=b.customer_id WHERE b.status IN ('requested','approved') ORDER BY b.created_at"),
    q<{ id: string; ref: string; start_date: string; end_date: string; status: string; name: string | null; vname: string; kind: string }>(
      `SELECT b.id, b.ref, b.start_date, b.end_date, b.status, u.name, v.name vname, CASE WHEN b.start_date BETWEEN $1 AND $2 AND b.status='confirmed' THEN 'pickup' ELSE 'return' END kind
         FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id LEFT JOIN users u ON u.id=b.customer_id
        WHERE (b.status='confirmed' AND b.start_date BETWEEN $1 AND $2) OR (b.status IN ('confirmed','in_progress') AND b.end_date BETWEEN $1 AND $2) ORDER BY least(b.start_date, b.end_date)`, [today, addDays(today, 7)]),
    financeSummary(p30), utilization(p30), funnel(p30),
    q<{ booking_id: string; ref: string }>("SELECT e.booking_id, b.ref FROM booking_events e JOIN bookings b ON b.id=e.booking_id WHERE e.type='conflict' AND b.status NOT IN ('cancelled','declined') AND e.created_at > now() - interval '30 days'"),
    q<{ n: number }>("SELECT count(*)::int n FROM inquiries WHERE status='new'"),
    q<{ n: number }>("SELECT count(*)::int n FROM agreement_templates WHERE status='approved'"),
  ]);
  const badEmails = await q<{ id: string; subject: string; status: string; booking_id: string | null; created_at: string }>(
    `SELECT n.id, n.subject, n.status, n.booking_id, n.created_at FROM notifications n
      WHERE n.channel='email' AND n.status IN ('failed','skipped') AND n.created_at > now() - interval '14 days'
        AND NOT EXISTS (SELECT 1 FROM notifications m WHERE m.channel='email' AND m.status='sent' AND m.subject=n.subject AND m.to_address=n.to_address AND m.created_at > n.created_at)
      ORDER BY n.created_at DESC LIMIT 10`);
  const setup = [
    !settings.site.pricingConfirmed && { t: "Confirm your rates, fees and deposit", href: "/admin/pricing" },
    !settings.booking.policiesApproved && { t: "Approve cancellation & rental policies", href: "/admin/settings" },
    !tpl[0]?.n && { t: "Review and approve the rental agreement template", href: "/admin/agreements" },
    !settings.business.phone && { t: "Add business phone & email", href: "/admin/settings" },
    paymentsMode() === "simulated" && { t: "Connect Stripe (test mode) for real checkout testing", href: "/admin/settings" },
    !process.env.SMTP_HOST && { t: "Connect an email provider so notifications are delivered", href: "/admin/settings" },
    !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && { t: "Enable push notifications (VAPID keys)", href: "/admin/settings" },
  ].filter(Boolean) as { t: string; href: string }[];

  return (
    <AdminPage title="Today" subtitle={prettyDate(today, { weekday: "long", month: "long", day: "numeric" })} sp={sp}>
      {conflicts.length > 0 && <div role="alert" className="mb-4 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900"><strong>Action needed:</strong> payment received for dates that are no longer free: {conflicts.map((c) => <Link key={c.booking_id} className="ml-2 underline" href={`/admin/bookings/${c.booking_id}`}>{c.ref}</Link>)}</div>}
      {badEmails.length > 0 && <div role="alert" data-testid="email-failures" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><strong>{badEmails.length} email{badEmails.length > 1 ? "s" : ""} not delivered</strong> in the last 14 days{badEmails.some((e) => e.status === "skipped") ? " (no email provider connected)" : ""}. Guests may be waiting on these:
        <ul className="mt-2 list-disc pl-5">{badEmails.slice(0, 5).map((e) => <li key={e.id}>{e.booking_id ? <Link className="underline" href={`/admin/bookings/${e.booking_id}`}>{e.subject}</Link> : e.subject} · {e.status === "failed" ? "failed" : "not sent"}</li>)}</ul></div>}
      <nav aria-label="Quick actions" className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {[["/admin/calendar", "Set nightly prices"], ["/admin/calendar", "Block dates"], ["/admin/fleet", "Add photos"], ["/admin/bookings/new", "Manual booking"], ["/admin/pricing", "Seasons & fees"], ["/", "View website"]].map(([h, l]) => (
          <Link key={l} href={h} className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-medium text-forest-900 ring-1 ring-line hover:bg-sand-100">{l}</Link>
        ))}
      </nav>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Requests" value={String(requests.filter((r) => r.status === "requested").length)} hint="awaiting your decision" href="/admin/bookings?status=requested" />
        <Stat label="Revenue · 30d" value={usd(fin.revenueCents)} hint="payments received" href="/admin/finance" />
        <Stat label="Utilization · 30d" value={util.length ? `${Math.round(util.reduce((s, u) => s + u.pct, 0) / util.length)}%` : "—"} hint="booked nights" href="/admin/calendar" />
        <Stat label="Visitors · 30d" value={String(fn.visitors)} hint={`${fn.organic} from search`} href="/admin/analytics" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Booking requests" actions={<Link href="/admin/bookings/new" className="text-sm font-medium text-sunset-700">+ Manual booking</Link>}>
          {requests.length === 0 ? <p className="text-sm text-muted">No pending requests. 🎉</p> : (
            <ul className="space-y-4">{requests.map((r) => (
              <li key={r.id} className="rounded-xl border border-sand-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Link href={`/admin/bookings/${r.id}`} className="font-semibold text-forest-900 underline-offset-2 hover:underline">{r.name ?? "Guest"} · {r.vname}</Link><StatusBadge status={r.status} />
                </div>
                <p className="mt-1 text-sm text-muted">{prettyDate(r.start_date)} → {prettyDate(r.end_date)} · {usd(r.total_cents)} · {r.guests ?? "?"} guests{r.pets ? " · pets" : ""}</p>
                {r.customer_message && <p className="mt-2 rounded-lg bg-sand-100 px-3 py-2 text-sm">“{r.customer_message.slice(0, 240)}”</p>}
                <p className="mt-1 text-xs text-muted">Hold expires {new Date(r.hold_expires_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" })}</p>
                {r.status === "requested" && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <form action={approve}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value="/admin" /><Submit tone="primary">Approve</Submit></form>
                    <details><summary className="btn btn-ghost cursor-pointer list-none">Decline</summary>
                      <form action={decline} className="mt-2 space-y-2"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value="/admin" /><textarea name="reason" className="input" placeholder="Message to guest (optional)" aria-label="Reason" /><Submit tone="danger" small>Confirm decline</Submit></form>
                    </details>
                  </div>
                )}
              </li>))}</ul>
          )}
        </Panel>
        <div className="space-y-6">
          <Panel title="Next 7 days">
            {upcoming.length === 0 ? <p className="text-sm text-muted">No pickups or returns this week.</p> : (
              <ul className="divide-y divide-sand-100">{upcoming.map((u) => (
                <li key={u.id + u.kind}><Link href={`/admin/bookings/${u.id}`} className="flex items-center justify-between py-2.5 text-sm">
                  <span><span className={`mr-2 rounded px-1.5 py-0.5 text-xs font-semibold ${u.kind === "pickup" ? "bg-emerald-100 text-emerald-900" : "bg-sky-100 text-sky-900"}`}>{u.kind === "pickup" ? "OUT" : "IN"}</span>{u.vname} · {u.name ?? u.ref}</span>
                  <span className="text-muted">{prettyDate(u.kind === "pickup" ? u.start_date : u.end_date, { weekday: "short", month: "short", day: "numeric" })}</span>
                </Link></li>))}</ul>
            )}
          </Panel>
          {fin.outstanding.length > 0 && <Panel title="Outstanding balances"><ul className="space-y-1 text-sm">{fin.outstanding.slice(0, 6).map((o) => <li key={o.id} className="flex justify-between"><Link className="underline" href={`/admin/bookings/${o.id}`}>{o.ref}</Link><span>{usd(o.balance)} {o.balance_due_date && <span className="text-xs text-muted">due {prettyDate(o.balance_due_date, { month: "short", day: "numeric" })}</span>}</span></li>)}</ul></Panel>}
          {newInq[0]?.n > 0 && <Panel title="Inquiries"><Link href="/admin/inquiries" className="text-sm underline">{newInq[0].n} new message(s)</Link></Panel>}
          {setup.length > 0 && (
            <Panel title="Launch checklist">
              <ul className="space-y-2 text-sm">{setup.map((s) => <li key={s.t}><Link className="flex items-center gap-2 text-forest-900 hover:underline" href={s.href}><span className="h-2 w-2 rounded-full bg-sunset-500" />{s.t}</Link></li>)}</ul>
            </Panel>
          )}
        </div>
      </div>
    </AdminPage>
  );
}
