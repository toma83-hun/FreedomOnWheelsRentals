"use server";
import { redirect } from "next/navigation";
import { adminAction, str, int, bool, AdminInputError, revalidatePublic } from "../_lib";
import { one, q } from "@/lib/db";
import { audit } from "@/lib/audit";
import { savePublicImage } from "@/lib/media";

const back = (fd: FormData) => str(fd, "back") || "/admin/content";

export const saveBlocks = adminAction(async (admin, fd) => {
  const keys = [...new Set([...fd.keys()].filter((k) => k.startsWith("block:")))];
  for (const k of keys) {
    const key = k.slice(6);
    if (!/^[a-z0-9_.]+$/.test(key)) continue;
    const v = key.endsWith(".approved") ? (fd.getAll(k).includes("on") ? "yes" : "") : String(fd.get(k) ?? "");
    await q("INSERT INTO content_blocks(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()", [key, String(v).slice(0, 50000)]);
  }
  await audit(admin.id, "content.blocks_save", "content_blocks");
  revalidatePublic();
  return "Page content saved";
}, { back });

export const savePost = adminAction(async (admin, fd) => {
  const id = str(fd, "id");
  const slug = str(fd, "slug", 120).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "");
  if (!slug || !str(fd, "title")) throw new AdminInputError("Title and URL slug are required");
  const status = str(fd, "status") === "published" ? "published" : "draft";
  let cover: string | null = str(fd, "cover_media_id") || null;
  const file = fd.get("cover");
  if (file instanceof File && file.size > 0) cover = (await savePublicImage(file, str(fd, "title", 200))).id;
  const vals = [str(fd, "type") === "blog" ? "blog" : "guide", slug, str(fd, "title", 200), str(fd, "excerpt", 400), str(fd, "body", 100000), status, str(fd, "seo_title", 120) || null, str(fd, "seo_description", 300) || null, cover, str(fd, "reviewed_note", 500) || null];
  if (id) await q(`UPDATE posts SET type=$2, slug=$3, title=$4, excerpt=$5, body=$6, status=$7, seo_title=$8, seo_description=$9, cover_media_id=$10, reviewed_note=$11,
                   published_at = CASE WHEN $7='published' THEN coalesce(published_at, now()) ELSE published_at END, updated_at=now() WHERE id=$1`, [id, ...vals]);
  else {
    const r = await one<{ id: string }>(`INSERT INTO posts(type, slug, title, excerpt, body, status, seo_title, seo_description, cover_media_id, reviewed_note, published_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, CASE WHEN $6='published' THEN now() END) RETURNING id`, vals);
    await audit(admin.id, "content.post_create", "post", r!.id);
    revalidatePublic();
    redirect(`/admin/content/posts/${r!.id}?msg=Saved`);
  }
  await audit(admin.id, "content.post_save", "post", id, { status });
  revalidatePublic();
  return status === "published" ? "Published" : "Draft saved";
}, { back: (fd) => (str(fd, "id") ? `/admin/content/posts/${str(fd, "id")}` : "/admin/content/posts/new") });

export const deletePost = adminAction(async (admin, fd) => {
  await q("DELETE FROM posts WHERE id=$1", [str(fd, "id")]);
  await audit(admin.id, "content.post_delete", "post", str(fd, "id"));
  revalidatePublic();
  return "Post deleted";
}, { back: () => "/admin/content" });

export const saveFaq = adminAction(async (admin, fd) => {
  const id = str(fd, "fid");
  const vals = [str(fd, "category", 60) || "General", str(fd, "question", 300), str(fd, "answer", 3000), bool(fd, "is_published"), int(fd, "sort_order") ?? 0];
  if (!vals[1] || !vals[2]) throw new AdminInputError("Question and answer required");
  if (id) await q("UPDATE faqs SET category=$2, question=$3, answer=$4, is_published=$5, sort_order=$6 WHERE id=$1", [id, ...vals]);
  else await q("INSERT INTO faqs(category, question, answer, is_published, sort_order) VALUES ($1,$2,$3,$4,$5)", vals);
  await audit(admin.id, "content.faq_save", "faq", id || null);
  revalidatePublic();
  return "FAQ saved";
}, { back });

export const deleteFaq = adminAction(async (admin, fd) => { await q("DELETE FROM faqs WHERE id=$1", [str(fd, "fid")]); revalidatePublic(); return "FAQ deleted"; }, { back });

export const saveTestimonial = adminAction(async (admin, fd) => {
  const id = str(fd, "tid");
  const permission = bool(fd, "permission_confirmed");
  const publish = bool(fd, "is_published");
  if (publish && !permission) throw new AdminInputError("You can only publish a review after confirming the guest gave permission.");
  const rating = int(fd, "rating");
  const vals = [str(fd, "author_name", 80), str(fd, "location", 80) || null, rating && rating >= 1 && rating <= 5 ? rating : null, str(fd, "body", 3000), str(fd, "source", 120), str(fd, "trip_date") || null, permission, publish];
  if (!vals[0] || !vals[3] || !vals[4]) throw new AdminInputError("Name, review text and source are required");
  if (id) await q("UPDATE testimonials SET author_name=$2, location=$3, rating=$4, body=$5, source=$6, trip_date=$7, permission_confirmed=$8, is_published=$9 WHERE id=$1", [id, ...vals]);
  else await q("INSERT INTO testimonials(author_name, location, rating, body, source, trip_date, permission_confirmed, is_published) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", vals);
  await audit(admin.id, "content.testimonial_save", "testimonial", id || null, { publish });
  revalidatePublic();
  return "Review saved";
}, { back });

export const deleteTestimonial = adminAction(async (admin, fd) => { await q("DELETE FROM testimonials WHERE id=$1", [str(fd, "tid")]); revalidatePublic(); return "Review deleted"; }, { back });
