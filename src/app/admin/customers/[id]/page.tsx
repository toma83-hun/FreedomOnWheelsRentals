import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { prettyDate, fmtDay } from "@/lib/dates";
import { usd } from "@/lib/money";
import { StatusBadge } from "@/components/ui";
import { AdminPage, Panel, Submit } from "../../_ui";
import { saveCustomerNotes, anonymiseCustomer } from "../actions";

export const metadata = { title: "Customer" };

export default async function Customer({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = await one<{ id: string; name: string; email: string; phone: string | null; notes: string | null; marketing_consent: boolean; marketing_consent_at: string | null; created_at: string; deleted_at: string | null }>("SELECT * FROM users WHERE id=$1 AND role='customer'", [id]);
  if (!c) notFound();
  const [bookings, docs, comms, agreements] = await Promise.all([
    q<{ id: string; ref: string; status: string; start_date: string; end_date: string; total_cents: number; vname: string; source: string }>("SELECT b.id, b.ref, b.status, b.start_date, b.end_date, b.total_cents, b.source, v.name vname FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id WHERE b.customer_id=$1 ORDER BY b.start_date DESC", [id]),
    q<{ id: string; kind: string; filename: string; status: string; created_at: string }>("SELECT id, kind, filename, status, created_at FROM documents WHERE user_id=$1 ORDER BY created_at DESC", [id]),
    q<{ channel: string; subject: string; status: string; created_at: string }>("SELECT channel, subject, status, created_at FROM notifications WHERE user_id=$1 AND channel <> 'in_app' ORDER BY created_at DESC LIMIT 50", [id]),
    q<{ id: string; status: string; signed_at: string | null; ref: string }>("SELECT a.id, a.status, a.signed_at, b.ref FROM agreements a JOIN bookings b ON b.id=a.booking_id WHERE b.customer_id=$1 ORDER BY a.created_at DESC", [id]),
  ]);
  return (
    <AdminPage title={c.name} subtitle={`Customer since ${fmtDay(c.created_at)}`} sp={sp}>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-6">
          <Panel title="Contact"><p className="text-sm"><a className="underline" href={`mailto:${c.email}`}>{c.email}</a></p>{c.phone && <p className="text-sm"><a className="underline" href={`tel:${c.phone}`}>{c.phone}</a></p>}
            <p className="mt-2 text-sm">Marketing: {c.marketing_consent ? `opted in ${c.marketing_consent_at ? fmtDay(c.marketing_consent_at) : ""}` : "not opted in"}</p></Panel>
          <Panel title="Private notes"><form action={saveCustomerNotes} className="space-y-2"><input type="hidden" name="id" value={c.id} /><textarea className="input" name="notes" rows={4} defaultValue={c.notes ?? ""} aria-label="Notes" /><Submit small>Save</Submit></form></Panel>
          <Panel title="Documents">{docs.length === 0 ? <p className="text-sm text-muted">None</p> : <ul className="space-y-1 text-sm">{docs.map((d) => <li key={d.id} className="flex justify-between"><a className="underline" href={`/api/files/${d.id}`} target="_blank" rel="noopener">{d.kind.replace("_", " ")} · {d.filename}</a><StatusBadge status={d.status} /></li>)}</ul>}</Panel>
          <Panel title="Privacy"><details><summary className="cursor-pointer text-sm text-red-700">Delete personal data…</summary>
            <form action={anonymiseCustomer} className="mt-2 space-y-2"><input type="hidden" name="id" value={c.id} /><p className="text-xs text-muted">Removes name, contact info, documents and signatures. Booking and payment records stay (de-identified) for accounting.</p><input className="input" name="confirm" placeholder="Type DELETE" aria-label="Confirm" /><Submit tone="danger" small>Delete personal data</Submit></form></details></Panel>
        </div>
        <div className="space-y-6">
          <Panel title={`Reservations (${bookings.length})`}><ul className="space-y-2">{bookings.map((b) => <li key={b.id}><Link href={`/admin/bookings/${b.id}`} className="flex flex-wrap justify-between gap-2 rounded-lg bg-sand-50 p-3 text-sm"><span>{b.vname} · {prettyDate(b.start_date)} → {prettyDate(b.end_date)} <span className="text-muted">({b.source})</span></span><span className="flex items-center gap-2"><StatusBadge status={b.status} />{usd(b.total_cents)}</span></Link></li>)}</ul></Panel>
          <Panel title="Rental agreements">{agreements.length === 0 ? <p className="text-sm text-muted">None</p> : <ul className="space-y-1 text-sm">{agreements.map((a) => <li key={a.id} className="flex justify-between"><span>{a.ref}</span><span className="flex items-center gap-2"><StatusBadge status={a.status} /><a className="underline" href={`/api/agreements/${a.id}/pdf`}>PDF</a></span></li>)}</ul>}</Panel>
          <Panel title="Communication history">{comms.length === 0 ? <p className="text-sm text-muted">No messages sent.</p> : <ul className="space-y-1 text-sm">{comms.map((m, i) => <li key={i} className="flex justify-between gap-2"><span>{m.subject}</span><span className="whitespace-nowrap text-xs text-muted">{m.channel} · {m.status} · {fmtDay(m.created_at)}</span></li>)}</ul>}</Panel>
        </div>
      </div>
    </AdminPage>
  );
}
