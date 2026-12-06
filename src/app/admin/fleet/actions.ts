"use server";
import { adminAction, str, int, cents, bool, AdminInputError, revalidatePublic } from "../_lib";
import { one, q } from "@/lib/db";
import { audit } from "@/lib/audit";
import { deletePublicImageFiles, savePublicImage } from "@/lib/media";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { aHash, hamming, hashToHex, hexToHash, SAME_PHOTO_BITS } from "@/lib/photo-hash";

const back = (fd: FormData) => `/admin/fleet/${str(fd, "id")}`;

function parseSpecs(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) { const i = line.indexOf(":"); if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  return out;
}
/** Marketplace ratings from the form; a row with a blank score is dropped (hidden). */
function parseRatings(fd: FormData): { source: string; score: number; count: number; asOf: string }[] {
  const out = [];
  for (const i of [0, 1, 2]) {
    const raw = str(fd, `rating_score_${i}`);
    if (!raw) continue;
    const score = Number(raw), count = int(fd, `rating_count_${i}`), source = str(fd, `rating_source_${i}`, 40), asOf = str(fd, `rating_as_of_${i}`);
    if (!(score >= 0 && score <= 5)) throw new AdminInputError("Rating score must be between 0 and 5");
    if (!count || count < 1) throw new AdminInputError("Enter the number of reviews each rating is based on");
    if (!source) throw new AdminInputError("Name the marketplace each rating comes from");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new AdminInputError("Enter the date you copied each rating");
    out.push({ source, score: Math.round(score * 100) / 100, count, asOf });
  }
  return out;
}
const lines = (t: string) => t.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 80);

export const saveVehicle = adminAction(async (admin, fd) => {
  const id = str(fd, "id");
  const slug = str(fd, "slug", 100).toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  if (!slug) throw new AdminInputError("URL slug is required");
  const rules = { petsAllowed: str(fd, "pets") === "yes" ? true : str(fd, "pets") === "no" ? false : null, smokingAllowed: false,
    pickupTime: str(fd, "pickup_time", 60) || null, returnTime: str(fd, "return_time", 60) || null };
  await q(`UPDATE vehicles SET name=$2, slug=$3, year=$4, make=$5, model=$6, vehicle_class=$7, length_ft=$8, sleeps=$9, seatbelts=$10, tagline=$11, description=$12,
           specs=$13, amenities=$14, included_equipment=$15, rules=$16, is_active=$17, data_verified=$18, sort_order=coalesce($19, sort_order),
           base_nightly_cents=$20, weekend_nightly_cents=$21, min_nights=$22, max_nights=$23, turnaround_days=$24, included_miles_per_night=$25, extra_mile_cents=$26,
           generator_hours_per_night=$27, extra_generator_hour_cents=$28, security_deposit_cents=$29, seo_title=$30, seo_description=$31, owner_id=coalesce(nullif($32,'')::uuid, owner_id), marketplace_ratings=$33, marketplace_reviews=(SELECT coalesce(jsonb_agg(e ORDER BY n), '[]'::jsonb) FROM jsonb_array_elements(marketplace_reviews) WITH ORDINALITY AS t(e, n) WHERE NOT ((n - 1)::int = ANY($34::int[]))), updated_at=now() WHERE id=$1`,
    [id, str(fd, "name", 120), slug, int(fd, "year"), str(fd, "make", 60) || null, str(fd, "model", 60) || null, str(fd, "vehicle_class", 60) || null,
      str(fd, "length_ft") || null, int(fd, "sleeps"), int(fd, "seatbelts"), str(fd, "tagline", 200) || null, str(fd, "description", 20000),
      JSON.stringify(parseSpecs(str(fd, "specs", 10000))), JSON.stringify(lines(str(fd, "amenities", 5000))), JSON.stringify(lines(str(fd, "equipment", 5000))), JSON.stringify(rules),
      bool(fd, "is_active"), bool(fd, "data_verified"), int(fd, "sort_order"),
      cents(fd, "base_nightly") ?? 0, cents(fd, "weekend_nightly"), int(fd, "min_nights") ?? 1, int(fd, "max_nights"), int(fd, "turnaround_days") ?? 0,
      str(fd, "unlimited_miles") === "on" ? null : int(fd, "included_miles"), cents(fd, "extra_mile") ?? 0,
      str(fd, "unlimited_generator") === "on" ? null : int(fd, "generator_hours"), cents(fd, "extra_generator") ?? 0, cents(fd, "deposit") ?? 0,
      str(fd, "seo_title", 120) || null, str(fd, "seo_description", 300) || null, str(fd, "owner_id"), JSON.stringify(parseRatings(fd)),
      [...fd.keys()].filter((k) => /^review_remove_\d+$/.test(k)).map((k) => Number(k.slice(14)))]);
  await audit(admin.id, "vehicle.update", "vehicle", id, { active: bool(fd, "is_active") });
  revalidatePublic();
  return "Vehicle saved";
}, { back });

export const createVehicle = async (fd: FormData) => {
  await adminAction(async (admin, f) => {
    const name = str(f, "name", 120);
    if (!name) throw new AdminInputError("Name required");
    const slug = `${name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Math.random().toString(36).slice(2, 6);
    const owner = await one<{ id: string }>("SELECT id FROM vehicle_owners WHERE is_business LIMIT 1");
    const v = await one<{ id: string }>("INSERT INTO vehicles(name, slug, owner_id, is_active) VALUES ($1,$2,$3,false) RETURNING id", [name, slug, owner?.id ?? null]);
    await audit(admin.id, "vehicle.create", "vehicle", v!.id);
    redirect(`/admin/fleet/${v!.id}?msg=Created — fill in the details and activate when ready`);
  }, { back: () => "/admin/fleet" })(fd);
};

export const uploadPhotos = adminAction(async (admin, fd) => {
  const id = str(fd, "id");
  const files = fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) throw new AdminInputError("Choose at least one photo");
  if (!bool(fd, "authorized")) throw new AdminInputError("Please confirm you own or are authorized to use these photos");
  const alt = str(fd, "alt", 300);
  if (alt.length < 5) throw new AdminInputError("Add a short description (alt text) for accessibility and SEO");
  const category = str(fd, "category");
  const max = await one<{ m: number }>("SELECT coalesce(max(sort_order),0)::int m FROM vehicle_photos WHERE vehicle_id=$1", [id]);
  let i = max?.m ?? 0;
  for (const f of files.slice(0, 20)) {
    const m = await savePublicImage(f, alt, `Uploaded by owner ${new Date().toISOString().slice(0, 10)}`);
    await q("INSERT INTO vehicle_photos(vehicle_id, media_id, category, alt, sort_order) VALUES ($1,$2,$3,$4,$5)", [id, m.id, ["exterior", "interior", "amenity", "other"].includes(category) ? category : "other", alt, ++i]);
  }
  await audit(admin.id, "vehicle.photos_upload", "vehicle", id, { count: files.length });
  revalidatePublic();
  return `${files.length} photo(s) uploaded`;
}, { back });

export const updatePhoto = adminAction(async (admin, fd) => {
  const pid = str(fd, "photoId");
  if (str(fd, "op") === "delete") {
    const r = await one<{ storage_key: string; media_id: string; original_key: string | null }>("DELETE FROM vehicle_photos p USING media m WHERE p.id=$1 AND m.id=p.media_id RETURNING m.storage_key, m.original_key, p.media_id", [pid]);
    // Keep the file if the same image is still used elsewhere (e.g. as a blog cover).
    const gone = r ? await one<{ id: string }>("DELETE FROM media WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM posts WHERE cover_media_id=$1) AND NOT EXISTS (SELECT 1 FROM vehicle_photos WHERE media_id=$1) RETURNING id", [r.media_id]) : null;
    if (r && gone) await deletePublicImageFiles(r.storage_key, r.original_key);
    revalidatePublic();
    return "Photo deleted";
  }
  const op = str(fd, "op");
  if (op === "up" || op === "down") {
    // Swap with the neighbouring photo; ties in sort_order are resolved by id so the order is always total.
    const cmp = op === "up" ? "<" : ">", dir = op === "up" ? "DESC" : "ASC";
    await q(`WITH me AS (SELECT id, sort_order, vehicle_id FROM vehicle_photos WHERE id=$1 AND vehicle_id=$2),
             nb AS (SELECT p.id, p.sort_order FROM vehicle_photos p, me WHERE p.vehicle_id=me.vehicle_id AND (p.sort_order, p.id) ${cmp} (me.sort_order, me.id) ORDER BY p.sort_order ${dir}, p.id ${dir} LIMIT 1),
             pair AS (SELECT me.id a, me.sort_order ao, nb.id b, nb.sort_order bo FROM me, nb)
             UPDATE vehicle_photos v SET sort_order = CASE WHEN v.id = pair.a THEN (CASE WHEN pair.ao = pair.bo THEN pair.bo ${op === "up" ? "-" : "+"} 1 ELSE pair.bo END) ELSE pair.ao END
             FROM pair WHERE v.id IN (pair.a, pair.b)`, [pid, str(fd, "id")]);
    revalidatePublic();
    return "Photo moved";
  }
  if (op === "first") await q("UPDATE vehicle_photos SET sort_order = (SELECT coalesce(min(sort_order),0) - 1 FROM vehicle_photos WHERE vehicle_id=$2) WHERE id=$1", [pid, str(fd, "id")]);
  else await q("UPDATE vehicle_photos SET alt=$2, category=$3 WHERE id=$1", [pid, str(fd, "alt", 300), str(fd, "category")]);
  revalidatePublic();
  return "Photo updated";
}, { back });

/**
 * One photo from the bulk uploader (the browser sends a folder one file at a time, so dozens of photos never hit the
 * request size limit). Skips pictures already in this RV's gallery (perceptual match), keeps a private full-resolution
 * copy, and returns a status instead of redirecting so the uploader can show progress.
 */
export async function uploadOnePhoto(fd: FormData): Promise<{ status: "added" | "duplicate" | "error"; message?: string }> {
  const admin = await requireAdmin();
  const id = str(fd, "id");
  const f = fd.get("photo");
  if (!(f instanceof File) || !f.size) return { status: "error", message: "No file" };
  if (str(fd, "authorized") !== "yes") return { status: "error", message: "Please confirm you own or are authorized to use these photos" };
  const v = await one<{ id: string; name: string; year: number | null }>("SELECT id, name, year FROM vehicles WHERE id=$1", [id]);
  if (!v) return { status: "error", message: "RV not found" };
  try {
    const buf = Buffer.from(await f.arrayBuffer());
    const h = await aHash(buf);
    const existing = await q<{ phash: string }>("SELECT phash FROM vehicle_photos WHERE vehicle_id=$1 AND phash IS NOT NULL", [id]);
    if (existing.some((e) => hamming(hexToHash(e.phash), h) <= SAME_PHOTO_BITS)) return { status: "duplicate" };
    const category = ["exterior", "interior", "amenity", "other"].includes(str(fd, "category")) ? str(fd, "category") : "other";
    const n = (await one<{ n: number; m: number }>("SELECT count(*)::int n, coalesce(max(sort_order),0)::int m FROM vehicle_photos WHERE vehicle_id=$1", [id]))!;
    const alt = `${v.year ? `${v.year} ` : ""}${v.name}, photo ${n.n + 1}`;
    const m = await savePublicImage(f, alt, `Owner photo, uploaded ${new Date().toISOString().slice(0, 10)}`, { keepOriginal: true });
    await q("INSERT INTO vehicle_photos(vehicle_id, media_id, category, alt, sort_order, phash) VALUES ($1,$2,$3,$4,$5,$6)", [id, m.id, category, alt, n.m + 1, hashToHex(h)]);
    await audit(admin.id, "vehicle.photo_bulk_upload", "vehicle", id, { file: f.name.slice(0, 120) });
    revalidatePublic();
    return { status: "added" };
  } catch (e) {
    console.error("bulk photo upload", e);
    return { status: "error", message: e instanceof Error && e.name !== "Error" ? e.message : "This image couldn't be processed. Try exporting it as JPG." };
  }
}
