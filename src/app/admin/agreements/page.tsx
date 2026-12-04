import { fmtDateTime } from "@/lib/dates";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { TEMPLATE_VARIABLES, type Template } from "@/lib/agreements";
import { renderMarkdown } from "@/lib/markdown";
import { StatusBadge } from "@/components/ui";
import { AdminPage, Check, Field, Panel, Submit } from "../_ui";
import { saveTemplateVersion, approveTemplate } from "./actions";

export const metadata = { title: "Agreements" };

export default async function Agreements({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const versions = await q<Template>("SELECT * FROM agreement_templates ORDER BY version DESC");
  const latest = versions[0];
  const signed = await q<{ id: string; ref: string; signer_name: string; signed_at: string; version: number }>("SELECT a.id, b.ref, a.signer_name, a.signed_at, t.version FROM agreements a JOIN bookings b ON b.id=a.booking_id JOIN agreement_templates t ON t.id=a.template_id WHERE a.status='signed' ORDER BY a.signed_at DESC LIMIT 30");
  return (
    <AdminPage title="Rental agreement" sp={sp} subtitle="Edit the template yourself. Each save creates a new version; signed agreements keep the exact text that was signed.">
      {!versions.some((v) => v.status === "approved") && <p className="mb-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">No approved version yet. The current text is a <strong>development draft</strong> — have it reviewed (ideally by a California attorney) before approving. Customers see a DRAFT banner until then, and signing is blocked on the live site.</p>}
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel title={`Edit (based on v${latest?.version ?? 0})`}>
          <form action={saveTemplateVersion} className="space-y-3">
            <textarea name="body" className="input font-mono text-sm" rows={28} defaultValue={latest?.body ?? ""} aria-label="Agreement template" />
            <Field label="What changed?" name="note" />
            <Submit>Save as new draft version</Submit>
          </form>
          <details className="mt-4 text-sm"><summary className="cursor-pointer font-medium">Available placeholders</summary><p className="mt-2 font-mono text-xs leading-6">{TEMPLATE_VARIABLES.map((v) => `{{${v}}}`).join("  ")}</p></details>
        </Panel>
        <div className="space-y-6">
          <Panel title="Versions">
            <ul className="space-y-3">{versions.map((v) => (
              <li key={v.id} className="rounded-xl border border-sand-200 p-3 text-sm">
                <div className="flex justify-between"><strong>v{v.version}</strong><StatusBadge status={v.status} /></div>
                <p className="text-xs text-muted">{fmtDateTime(v.created_at)}{v.change_note ? ` — ${v.change_note}` : ""}</p>
                <details className="mt-2"><summary className="cursor-pointer text-xs underline">Read</summary><div className="prose-fow mt-2 max-h-80 overflow-y-auto text-xs" dangerouslySetInnerHTML={{ __html: renderMarkdown(v.body) }} /></details>
                {v.status === "draft" && <form action={approveTemplate} className="mt-2"><input type="hidden" name="tid" value={v.id} /><Check name="confirm" label="I've reviewed this agreement and approve it for customers" /><Submit small tone="primary">Approve v{v.version}</Submit></form>}
              </li>))}</ul>
          </Panel>
          <Panel title="Recently signed">{signed.length === 0 ? <p className="text-sm text-muted">None yet.</p> : <ul className="space-y-1 text-sm">{signed.map((s) => <li key={s.id} className="flex justify-between"><span>{s.ref} · {s.signer_name} (v{s.version})</span><a className="underline" href={`/api/agreements/${s.id}/pdf`}>PDF</a></li>)}</ul>}</Panel>
        </div>
      </div>
    </AdminPage>
  );
}
