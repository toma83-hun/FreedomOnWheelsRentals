import "server-only";
import { q } from "./db";

export async function getBlocks(prefix: string): Promise<Record<string, string>> {
  const rows = await q<{ key: string; value: string }>("SELECT key, value FROM content_blocks WHERE key LIKE $1", [`${prefix}%`]);
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export type Photo = { id: string; vehicle_id: string; category: string; alt: string; storage_key: string; width: number | null; height: number | null;
  /** AI-generated picture supplied by the owner: always shown with a visible label, never as the homepage hero. */
  ai: boolean };
export async function vehiclePhotos(vehicleIds: string[]): Promise<Photo[]> {
  if (!vehicleIds.length) return [];
  return q<Photo>(
    `SELECT p.id, p.vehicle_id, p.category, p.alt, m.storage_key, m.width, m.height, coalesce(m.credit LIKE 'AI-generated%', false) AS ai
       FROM vehicle_photos p JOIN media m ON m.id = p.media_id WHERE p.vehicle_id = ANY($1) ORDER BY p.sort_order, p.id`, [vehicleIds]);
}
export const mediaUrl = (key: string) => `/media/${key.replace(/^public\//, "")}`;

export type Post = { id: string; type: "guide" | "blog"; slug: string; title: string; excerpt: string; body: string; status: string; seo_title: string | null; seo_description: string | null; published_at: string | null; updated_at: string; cover_key: string | null; reviewed_note: string | null };
export async function publishedPosts(type?: "guide" | "blog") {
  return q<Post>(
    `SELECT p.*, m.storage_key cover_key FROM posts p LEFT JOIN media m ON m.id = p.cover_media_id
      WHERE p.status = 'published' AND ($1::text IS NULL OR p.type = $1) ORDER BY p.published_at DESC NULLS LAST`, [type ?? null]);
}

export type Testimonial = { id: string; author_name: string; location: string | null; rating: number | null; body: string; source: string; trip_date: string | null };
export async function publishedTestimonials(limit = 50) {
  return q<Testimonial>("SELECT * FROM testimonials WHERE is_published AND permission_confirmed ORDER BY trip_date DESC NULLS LAST, created_at DESC LIMIT $1", [limit]);
}
