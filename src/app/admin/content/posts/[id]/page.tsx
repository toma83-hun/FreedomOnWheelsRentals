import { FileInput } from "@/components/file-input";
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { one } from "@/lib/db";
import { mediaUrl, type Post } from "@/lib/content";
import { AdminPage, Field, Panel, Submit } from "../../../_ui";
import { savePost, deletePost } from "../../actions";

export const metadata = { title: "Edit post" };

export default async function EditPost({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/.test(id)) notFound();
  const p = isNew ? null : await one<Post & { cover_media_id: string | null }>("SELECT p.*, m.storage_key cover_key FROM posts p LEFT JOIN media m ON m.id=p.cover_media_id WHERE p.id=$1", [id]);
  if (!isNew && !p) notFound();
  return (
    <AdminPage title={isNew ? "New guide / post" : p!.title} sp={sp} actions={!isNew && <Link className="btn btn-ghost" href={`/admin/content/posts/${id}/preview`} target="_blank">Preview</Link>}>
      <Panel>
        <form action={savePost} className="space-y-4">
          <input type="hidden" name="id" value={p?.id ?? ""} /><input type="hidden" name="cover_media_id" value={p?.cover_media_id ?? ""} />
          <div className="grid gap-4 sm:grid-cols-3">
            <div><label className="label">Type</label><select className="input" name="type" defaultValue={p?.type ?? "guide"}><option value="guide">Travel guide</option><option value="blog">Blog post</option></select></div>
            <div><label className="label">Status</label><select className="input" name="status" defaultValue={p?.status ?? "draft"}><option value="draft">Draft (hidden)</option><option value="published">Published</option></select></div>
            <Field label="URL slug" name="slug" defaultValue={p?.slug} required hint="e.g. joshua-tree-rv-trip-from-san-diego" />
          </div>
          <Field label="Title" name="title" defaultValue={p?.title} required />
          <Field label="Summary (shown in lists & search results)" name="excerpt" textarea rows={2} defaultValue={p?.excerpt} />
          <Field label="Article (Markdown: ## Heading, - bullet, **bold**, [link](https://…))" name="body" textarea rows={22} defaultValue={p?.body} />
          <div className="grid gap-4 sm:grid-cols-2"><Field label="SEO title" name="seo_title" defaultValue={p?.seo_title} /><Field label="Meta description" name="seo_description" defaultValue={p?.seo_description} /></div>
          <Field label="Review / fact-check notes (private)" name="reviewed_note" textarea rows={2} defaultValue={p?.reviewed_note} />
          <div>{p?.cover_key && /* eslint-disable-next-line @next/next/no-img-element */ <img src={mediaUrl(p.cover_key)} alt="" className="mb-2 h-32 rounded-lg object-cover" />}<label className="label">Cover image</label><FileInput className="input" name="cover" accept="image/jpeg,image/png,image/webp,image/heic" /></div>
          <Submit tone="primary">Save</Submit>
        </form>
        {!isNew && <form action={deletePost} className="mt-6"><input type="hidden" name="id" value={p!.id} /><button className="text-sm text-red-700 underline">Delete this post</button></form>}
      </Panel>
    </AdminPage>
  );
}
