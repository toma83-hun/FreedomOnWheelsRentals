import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { StatusBadge } from "@/components/ui";
import { AdminPage, Check, Field, Panel, Submit } from "../_ui";
import { saveBlocks, saveFaq, deleteFaq, saveTestimonial, deleteTestimonial } from "./actions";

export const metadata = { title: "Website" };

const BLOCKS: { key: string; label: string; rows?: number }[] = [
  { key: "home.hero.eyebrow", label: "Homepage — small heading" }, { key: "home.hero.title", label: "Homepage — headline" },
  { key: "home.hero.subtitle", label: "Homepage — intro", rows: 3 }, { key: "home.why.title", label: "Homepage — 'why book direct' heading" },
  { key: "about.title", label: "About — headline" }, { key: "about.body", label: "About — story (Markdown)", rows: 8 },
  { key: "page.policies", label: "Rental policies page (Markdown)", rows: 12 }, { key: "page.terms", label: "Terms & conditions (Markdown)", rows: 12 }, { key: "page.privacy", label: "Privacy policy (Markdown)", rows: 12 },
];

export default async function Content({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const [blocks, posts, faqs, reviews] = await Promise.all([
    q<{ key: string; value: string }>("SELECT key, value FROM content_blocks"),
    q<{ id: string; type: string; title: string; slug: string; status: string; updated_at: string }>("SELECT id, type, title, slug, status, updated_at FROM posts ORDER BY updated_at DESC"),
    q<{ id: string; category: string; question: string; answer: string; is_published: boolean; sort_order: number }>("SELECT * FROM faqs ORDER BY sort_order"),
    q<{ id: string; author_name: string; location: string | null; rating: number | null; body: string; source: string; trip_date: string | null; permission_confirmed: boolean; is_published: boolean }>("SELECT * FROM testimonials ORDER BY created_at DESC"),
  ]);
  const val = (k: string) => blocks.find((b) => b.key === k)?.value ?? "";
  return (
    <AdminPage title="Website" sp={sp} actions={<Link href="/admin/content/posts/new" className="btn btn-primary">+ New guide / post</Link>}>
      <div className="space-y-6">
        <Panel title="Travel guides & blog">
          <ul className="divide-y divide-sand-100">{posts.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"><Link className="font-medium underline" href={`/admin/content/posts/${p.id}`}>{p.title}</Link><span className="flex items-center gap-2 text-xs text-muted">{p.type} · <StatusBadge status={p.status} /></span></li>)}</ul>
          <p className="mt-3 text-xs text-muted">See docs/CONTENT-ROADMAP.md for the planned topics. Publish only content that's accurate and reviewed.</p>
        </Panel>
        <Panel title="Page text">
          <form action={saveBlocks} className="space-y-4">
            {BLOCKS.map((b) => <div key={b.key}><Field label={b.label} name={`block:${b.key}`} defaultValue={val(b.key)} textarea={!!b.rows} rows={b.rows} />
              {b.key.startsWith("page.") && <input type="hidden" name={`block:${b.key}.approved`} value="" />}{b.key.startsWith("page.") && <Check name={`block:${b.key}.approved`} label="Approved for publication (removes the DRAFT notice)" defaultChecked={val(`${b.key}.approved`) === "yes"} />}</div>)}
            <Submit>Save page text</Submit>
          </form>
        </Panel>
        <Panel title="FAQs">
          <ul className="space-y-2">{faqs.map((f) => (
            <li key={f.id}><details className="rounded-xl border border-sand-200 p-3"><summary className="flex cursor-pointer justify-between gap-2 text-sm"><span>{f.question}</span><span className="text-xs text-muted">{f.category}{!f.is_published && " · hidden"}</span></summary>
              <form action={saveFaq} className="mt-3 grid gap-2"><input type="hidden" name="fid" value={f.id} /><div className="grid gap-2 sm:grid-cols-[1fr_100px]"><Field label="Category" name="category" defaultValue={f.category} /><Field label="Order" name="sort_order" type="number" defaultValue={f.sort_order} /></div><Field label="Question" name="question" defaultValue={f.question} /><Field label="Answer" name="answer" textarea defaultValue={f.answer} /><Check name="is_published" label="Published" defaultChecked={f.is_published} /><div><Submit small>Save</Submit></div></form>
              <form action={deleteFaq} className="mt-2"><input type="hidden" name="fid" value={f.id} /><button className="text-xs text-red-700 underline">Delete</button></form></details></li>))}</ul>
          <details className="mt-3"><summary className="btn btn-ghost cursor-pointer list-none">+ Add FAQ</summary><form action={saveFaq} className="mt-3 grid gap-2"><Field label="Category" name="category" defaultValue="General" /><Field label="Question" name="question" /><Field label="Answer" name="answer" textarea /><Check name="is_published" label="Published" defaultChecked /><div><Submit small>Add</Submit></div></form></details>
        </Panel>
        <Panel title="Guest reviews">
          <p className="mb-3 text-sm text-muted">Only add real reviews, with the guest's permission. Reviews copied from marketplaces require the reviewer's permission and should name the source.</p>
          <ul className="space-y-2">{reviews.map((t) => (
            <li key={t.id}><details className="rounded-xl border border-sand-200 p-3"><summary className="flex cursor-pointer justify-between text-sm"><span>{t.author_name}: “{t.body.slice(0, 60)}…”</span><span className="text-xs">{t.is_published ? "published" : "hidden"}</span></summary><ReviewForm t={t} />
              <form action={deleteTestimonial} className="mt-2"><input type="hidden" name="tid" value={t.id} /><button className="text-xs text-red-700 underline">Delete</button></form></details></li>))}</ul>
          <details className="mt-3"><summary className="btn btn-ghost cursor-pointer list-none">+ Add review</summary><ReviewForm /></details>
        </Panel>
      </div>
    </AdminPage>
  );
}

function ReviewForm({ t }: { t?: { id: string; author_name: string; location: string | null; rating: number | null; body: string; source: string; trip_date: string | null; permission_confirmed: boolean; is_published: boolean } }) {
  return (
    <form action={saveTestimonial} className="mt-3 grid gap-2 sm:grid-cols-2">
      <input type="hidden" name="tid" value={t?.id ?? ""} />
      <Field label="Name as approved (e.g. Sarah M.)" name="author_name" defaultValue={t?.author_name} /><Field label="Location" name="location" defaultValue={t?.location} />
      <Field label="Rating (1–5)" name="rating" type="number" defaultValue={t?.rating} /><Field label="Trip date" name="trip_date" type="date" defaultValue={t?.trip_date} />
      <div className="sm:col-span-2"><Field label="Review" name="body" textarea defaultValue={t?.body} /></div>
      <Field label="Source" name="source" defaultValue={t?.source ?? "Direct booking guest"} hint="e.g. 'Direct booking guest' or 'Outdoorsy review, shared with permission'" />
      <div><Check name="permission_confirmed" label="Guest gave permission to publish" defaultChecked={t?.permission_confirmed} /><Check name="is_published" label="Show on website" defaultChecked={t?.is_published} /></div>
      <div><Submit small>Save review</Submit></div>
    </form>
  );
}
