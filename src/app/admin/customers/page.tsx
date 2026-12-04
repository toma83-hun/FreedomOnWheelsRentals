import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { usd } from "@/lib/money";
import { AdminPage } from "../_ui";

export const metadata = { title: "Customers" };

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; msg?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const rows = await q<{ id: string; name: string; email: string; phone: string | null; trips: number; completed: number; spent: number; marketing_consent: boolean; created_at: string }>(
    `SELECT u.id, u.name, u.email, u.phone, u.marketing_consent, u.created_at,
       count(b.id)::int trips, count(b.id) FILTER (WHERE b.status='completed')::int completed,
       coalesce(sum(b.total_cents) FILTER (WHERE b.status IN ('confirmed','in_progress','completed')),0)::int spent
     FROM users u LEFT JOIN bookings b ON b.customer_id=u.id WHERE u.role='customer' AND u.deleted_at IS NULL
       AND ($1 = '' OR u.name ILIKE '%'||$1||'%' OR u.email ILIKE '%'||$1||'%' OR u.phone ILIKE '%'||$1||'%')
     GROUP BY u.id ORDER BY max(b.created_at) DESC NULLS LAST, u.created_at DESC LIMIT 300`, [(sp.q ?? "").slice(0, 80)]);
  return (
    <AdminPage title="Customers" sp={sp} subtitle={`${rows.length} shown · ${rows.filter((r) => r.marketing_consent).length} opted in to marketing`}>
      <form><input className="input" name="q" defaultValue={sp.q} placeholder="Search name, email or phone" aria-label="Search customers" /></form>
      <ul className="mt-4 space-y-2">{rows.map((c) => (
        <li key={c.id}><Link href={`/admin/customers/${c.id}`} className="card flex flex-wrap items-center justify-between gap-2 p-4 hover:shadow-lg">
          <div><p className="font-semibold text-forest-900">{c.name}{c.completed > 0 && <span className="ml-2 rounded-full bg-gold-400/30 px-2 py-0.5 text-xs">Returning</span>}</p><p className="text-sm text-muted">{c.email}{c.phone ? ` · ${c.phone}` : ""}</p></div>
          <p className="text-sm">{c.trips} trips · {usd(c.spent)}</p>
        </Link></li>))}</ul>
    </AdminPage>
  );
}
