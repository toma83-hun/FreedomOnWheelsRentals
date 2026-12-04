import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { usd } from "@/lib/money";
import { AdminPage, Panel, Submit } from "../_ui";
import { createVehicle } from "./actions";

export const metadata = { title: "Fleet" };

export default async function Fleet({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const rows = await q<{ id: string; name: string; year: number | null; is_active: boolean; data_verified: boolean; base_nightly_cents: number; photos: number; owner: string | null }>(
    "SELECT v.id, v.name, v.year, v.is_active, v.data_verified, v.base_nightly_cents, (SELECT count(*)::int FROM vehicle_photos p WHERE p.vehicle_id=v.id) photos, o.name owner FROM vehicles v LEFT JOIN vehicle_owners o ON o.id=v.owner_id ORDER BY v.sort_order");
  return (
    <AdminPage title="Fleet" sp={sp}>
      <ul className="grid gap-3 md:grid-cols-2">{rows.map((v) => (
        <li key={v.id}><Link href={`/admin/fleet/${v.id}`} className="card block p-5 hover:shadow-lg">
          <div className="flex items-start justify-between gap-2"><p className="text-lg font-semibold text-forest-900">{v.year} {v.name}</p><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${v.is_active ? "bg-emerald-100 text-emerald-900" : "bg-zinc-200 text-zinc-700"}`}>{v.is_active ? "Live" : "Hidden"}</span></div>
          <p className="mt-1 text-sm text-muted">{v.base_nightly_cents ? `${usd(v.base_nightly_cents)}/night` : "No rate set"} · {v.photos} photos · {v.data_verified ? "verified" : "details unverified"}{v.owner ? ` · ${v.owner}` : ""}</p>
        </Link></li>))}</ul>
      <Panel title="Add an RV" className="mt-6"><form action={createVehicle} className="flex flex-wrap gap-2"><input className="input max-w-sm" name="name" placeholder="e.g. 2022 Thor Ace 30.4" required aria-label="New RV name" /><Submit>Add</Submit></form></Panel>
    </AdminPage>
  );
}
