import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { AdminPage, Panel } from "../_ui";

export const metadata = { title: "Audit log" };

export default async function Audit() {
  await requireAdmin();
  const rows = await q<{ id: string; action: string; entity: string | null; entity_id: string | null; ip: string | null; created_at: string; email: string | null }>(
    "SELECT a.id, a.action, a.entity, a.entity_id, a.ip, a.created_at, u.email FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 300");
  return (
    <AdminPage title="Audit log" subtitle="Security-relevant and administrative actions (latest 300).">
      <Panel><div className="overflow-x-auto"><table className="w-full min-w-[600px] text-xs"><thead><tr className="text-left text-muted"><th className="py-1">When</th><th>Who</th><th>Action</th><th>Target</th><th>IP</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id} className="border-t border-sand-100"><td className="py-1.5 whitespace-nowrap">{new Date(r.created_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles" })}</td><td>{r.email ?? "system"}</td><td>{r.action}</td><td>{r.entity}{r.entity_id ? ` ${r.entity_id.slice(0, 8)}` : ""}</td><td>{r.ip ?? ""}</td></tr>)}</tbody></table></div></Panel>
    </AdminPage>
  );
}
