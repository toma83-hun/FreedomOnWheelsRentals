import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { Breadcrumbs, JsonLd, PageHero } from "./ui";
import { one } from "@/lib/db";
import { mediaUrl, publishedPosts, type Post } from "@/lib/content";
import { renderMarkdown } from "@/lib/markdown";
import { breadcrumbJsonLd, pageMeta } from "@/lib/seo";
import { appUrl } from "@/lib/settings";
import { prettyDate } from "@/lib/dates";

const LABEL = { guide: { list: "Travel guides", base: "/guides" }, blog: { list: "Blog", base: "/blog" } } as const;

export async function PostList({ type, intro }: { type: "guide" | "blog"; intro: string }) {
  const posts = await publishedPosts(type);
  const l = LABEL[type];
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: l.list, path: l.base }])} />
      <PageHero eyebrow="Explore" title={l.list} intro={intro}><Breadcrumbs items={[{ name: "Home", path: "/" }, { name: l.list }]} /></PageHero>
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        {posts.length === 0 ? (
          <p className="max-w-xl text-lg text-muted">Our first {type === "guide" ? "guides" : "articles"} are being written and fact-checked. Check back soon.</p>
        ) : (
          <ul className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => (
              <li key={p.id} className="card overflow-hidden">
                <Link href={`${l.base}/${p.slug}`} className="block">
                  {p.cover_key && <div className="relative aspect-[16/9]"><Image src={mediaUrl(p.cover_key)} alt="" fill className="object-cover" unoptimized /></div>}
                  <div className="p-6">
                    <h2 className="text-xl font-semibold text-forest-900">{p.title}</h2>
                    <p className="mt-2 text-sm text-muted">{p.excerpt}</p>
                    <span className="mt-4 inline-block text-sm font-semibold text-sunset-600">Read more →</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export async function postBySlug(type: "guide" | "blog", slug: string) {
  return one<Post>("SELECT p.*, m.storage_key cover_key FROM posts p LEFT JOIN media m ON m.id=p.cover_media_id WHERE p.slug=$1 AND p.type=$2 AND p.status='published'", [slug, type]);
}

export async function postMeta(type: "guide" | "blog", slug: string) {
  const p = await postBySlug(type, slug);
  if (!p) return {};
  return pageMeta({ title: p.seo_title ?? p.title, description: p.seo_description ?? p.excerpt, path: `${LABEL[type].base}/${p.slug}`, type: "article", image: p.cover_key ? mediaUrl(p.cover_key) : undefined });
}

export function PostArticle({ post, preview = false }: { post: Post; preview?: boolean }) {
  const l = LABEL[post.type];
  return (
    <>
      {!preview && <JsonLd data={{ "@context": "https://schema.org", "@type": post.type === "guide" ? "Article" : "BlogPosting", headline: post.title, description: post.excerpt, datePublished: post.published_at, dateModified: post.updated_at, mainEntityOfPage: `${appUrl()}${l.base}/${post.slug}`, author: { "@type": "Organization", name: "FreedomOnWheels Rentals", "@id": `${appUrl()}/#business` }, publisher: { "@id": `${appUrl()}/#business` } }} />}
      {!preview && <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: l.list, path: l.base }, { name: post.title, path: `${l.base}/${post.slug}` }])} />}
      <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: l.list, path: l.base }, { name: post.title }]} />
        {preview && <p className="mt-4 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">Preview — status: {post.status}. {post.reviewed_note}</p>}
        <h1 className="mt-6 text-4xl font-semibold leading-tight text-forest-900 sm:text-5xl">{post.title}</h1>
        <p className="mt-4 text-lg text-muted">{post.excerpt}</p>
        {post.published_at && <p className="mt-3 text-sm text-muted">Updated {prettyDate(post.updated_at.slice(0, 10), { month: "long", day: "numeric", year: "numeric" })}</p>}
        {post.cover_key && <div className="relative mt-8 aspect-[16/9] overflow-hidden rounded-2xl"><Image src={mediaUrl(post.cover_key)} alt="" fill className="object-cover" priority unoptimized /></div>}
        <div className="prose-fow mt-8" dangerouslySetInnerHTML={{ __html: renderMarkdown(post.body) }} />
        <aside className="mt-12 rounded-2xl bg-forest-900 p-8 text-sand-100">
          <h2 className="text-2xl font-semibold text-white">Make it a motorhome trip</h2>
          <p className="mt-2">Pick up a fully equipped Class A in San Marcos and travel with Starlink and solar power.</p>
          <Link href="/rvs" className="btn btn-primary mt-5">Check availability</Link>
        </aside>
      </article>
    </>
  );
}

export async function PostPage({ type, slug }: { type: "guide" | "blog"; slug: string }) {
  const p = await postBySlug(type, slug);
  if (!p) notFound();
  return <PostArticle post={p} />;
}
