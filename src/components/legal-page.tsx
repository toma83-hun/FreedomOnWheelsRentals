import { Breadcrumbs, PageHero } from "./ui";
import { getBlocks } from "@/lib/content";
import { renderMarkdown } from "@/lib/markdown";

export async function LegalPage({ blockKey, title, path }: { blockKey: string; title: string; path: string }) {
  const b = await getBlocks(blockKey);
  const body = b[blockKey] ?? "";
  const approved = b[`${blockKey}.approved`] === "yes";
  return (
    <>
      <PageHero title={title}><Breadcrumbs items={[{ name: "Home", path: "/" }, { name: title }]} /></PageHero>
      <section className="mx-auto max-w-3xl px-4 py-14 sm:px-6" data-path={path}>
        {!approved && <p className="mb-8 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"><strong>Draft:</strong> this document has not yet been approved by FreedomOnWheels Rentals and is shown for preview only.</p>}
        <div className="prose-fow" dangerouslySetInnerHTML={{ __html: renderMarkdown(body) }} />
      </section>
    </>
  );
}
