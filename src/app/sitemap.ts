import type { MetadataRoute } from "next";
import { q } from "@/lib/db";
import { appUrl } from "@/lib/settings";

// Rendered per request: content, prices and SITE_MODE (indexing) change at runtime; builds need no database.
export const dynamic = "force-dynamic";


export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const now = new Date();
  const [vehicles, posts, reviews, legal] = await Promise.all([
    q<{ slug: string; updated_at: Date }>("SELECT slug, updated_at FROM vehicles WHERE is_active"),
    q<{ slug: string; type: string; updated_at: Date }>("SELECT slug, type, updated_at FROM posts WHERE status='published'"),
    q<{ n: number }>("SELECT count(*)::int n FROM testimonials WHERE is_published"),
    q<{ key: string }>("SELECT key FROM content_blocks WHERE key LIKE 'page.%.approved' AND value='yes'"),
  ]);
  // Only list index pages that actually have content (no thin/empty pages in the sitemap).
  const statics = ["", "/rvs", "/rv-rentals-san-diego", "/how-it-works", "/faq", "/about", "/contact"];
  // Legal pages are listed once approved (until then the live site shows only a short "being finalized" note).
  for (const k of ["policies", "terms", "privacy"]) if (legal.some((r) => r.key === `page.${k}.approved`)) statics.push(`/${k}`);
  if (posts.some((p) => p.type === "guide")) statics.push("/guides");
  if (posts.some((p) => p.type !== "guide")) statics.push("/blog");
  if ((reviews[0]?.n ?? 0) > 0) statics.push("/reviews");
  return [
    ...statics.map((p) => ({ url: `${base}${p}`, lastModified: now, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.6 })),
    ...vehicles.map((v) => ({ url: `${base}/rvs/${v.slug}`, lastModified: v.updated_at, changeFrequency: "weekly" as const, priority: 0.9 })),
    ...posts.map((p) => ({ url: `${base}/${p.type === "guide" ? "guides" : "blog"}/${p.slug}`, lastModified: p.updated_at, changeFrequency: "monthly" as const, priority: 0.7 })),
  ];
}
