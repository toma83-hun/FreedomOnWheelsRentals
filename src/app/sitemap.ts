import type { MetadataRoute } from "next";
import { q } from "@/lib/db";
import { appUrl } from "@/lib/settings";

// Rendered per request: content, prices and SITE_MODE (indexing) change at runtime; builds need no database.
export const dynamic = "force-dynamic";


export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const now = new Date();
  const statics = ["", "/rvs", "/rv-rentals-san-diego", "/how-it-works", "/guides", "/blog", "/faq", "/about", "/contact", "/reviews", "/policies", "/terms", "/privacy"];
  const [vehicles, posts] = await Promise.all([
    q<{ slug: string; updated_at: Date }>("SELECT slug, updated_at FROM vehicles WHERE is_active"),
    q<{ slug: string; type: string; updated_at: Date }>("SELECT slug, type, updated_at FROM posts WHERE status='published'"),
  ]);
  return [
    ...statics.map((p) => ({ url: `${base}${p}`, lastModified: now, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.6 })),
    ...vehicles.map((v) => ({ url: `${base}/rvs/${v.slug}`, lastModified: v.updated_at, changeFrequency: "weekly" as const, priority: 0.9 })),
    ...posts.map((p) => ({ url: `${base}/${p.type === "guide" ? "guides" : "blog"}/${p.slug}`, lastModified: p.updated_at, changeFrequency: "monthly" as const, priority: 0.7 })),
  ];
}
