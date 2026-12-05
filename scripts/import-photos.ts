/**
 * Bulk-import the owner's own RV photos into one fleet record.
 *
 *   npm run photos:import -- <vehicle-slug> <folder> [--dry-run] [--replace]
 *
 * Files are imported in name order. Name them  NN-category-short-description.jpg  where category is one of
 * exterior | interior | amenity | other, e.g.
 *   01-exterior-front-three-quarter.jpg   02-interior-living-area-slides-out.jpg   05-interior-king-bedroom.jpg
 * The description becomes the alt text ("Front three quarter") prefixed with the RV name; edit it later in
 * Admin → Fleet. The first file is the lead photo (listing hero and homepage hero).
 *
 * Duplicates (the same picture at different sizes, as marketplace galleries often hold) are found with a small
 * perceptual hash; only the largest copy is kept. Files already imported for this RV (same file name) are skipped.
 * Every image goes through the normal pipeline: metadata/GPS stripped, resized, WebP, responsive copies.
 * Photos only: nothing else about the vehicle is changed. Its publishing status is preserved.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { loadEnv } from "./env";

loadEnv();

const CATS = ["exterior", "interior", "amenity", "other"] as const;
const MIN_WIDTH = 1200; // smaller than this looks soft as a hero on large screens

import { aHash, hamming, hashToHex } from "../src/lib/photo-hash";

export function parseName(file: string): { category: (typeof CATS)[number]; description: string } {
  const base = path.basename(file, path.extname(file)).replace(/^\d+[-_ ]*/, "");
  const [first, ...rest] = base.split(/[-_ ]+/);
  const cat = (CATS as readonly string[]).includes(first?.toLowerCase()) ? (first.toLowerCase() as (typeof CATS)[number]) : "other";
  const words = (cat === "other" && first && !(CATS as readonly string[]).includes(first.toLowerCase()) ? [first, ...rest] : rest).join(" ").trim();
  return { category: cat, description: words ? words[0].toUpperCase() + words.slice(1) : "" };
}

/** Imports a folder of photos into one RV. Used by this CLI and by import-fleet-content.ts. Returns the number added. */
export async function importPhotos(slug: string, dir: string, { dry = false, replace = false } = {}): Promise<number> {
  const { q, one } = await import("../src/lib/db");
  const { savePublicImage, deletePublicImageFiles } = await import("../src/lib/media");
  const v = await one<{ id: string; name: string; year: number; is_active: boolean }>("SELECT id, name, year, is_active FROM vehicles WHERE slug=$1", [slug]);
  if (!v) throw new Error(`No vehicle with slug ${slug}`);

  const files = (await readdir(dir)).filter((f) => /\.(jpe?g|png|webp|heic|heif)$/i.test(f)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  type Item = { file: string; buf: Buffer; width: number; height: number; hash: bigint; dupOf?: string };
  const items: Item[] = [];
  for (const f of files) {
    const buf = await readFile(path.join(dir, f));
    try {
      const meta = await sharp(buf).rotate().metadata();
      const w = meta.autoOrient?.width ?? meta.width ?? 0, h = meta.autoOrient?.height ?? meta.height ?? 0;
      items.push({ file: f, buf, width: w, height: h, hash: await aHash(buf) });
    } catch { console.warn(`  skip ${f}: not a readable image`); }
  }
  // Perceptual duplicates: keep the largest copy, in the position of the first occurrence.
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    if (items[i].dupOf || items[j].dupOf || hamming(items[i].hash, items[j].hash) > 4) continue;
    if (items[j].width * items[j].height > items[i].width * items[i].height) { const keep = items[j]; items[j] = { ...items[i], dupOf: keep.file }; items[i] = keep; }
    else items[j].dupOf = items[i].file;
  }
  const keep = items.filter((x) => !x.dupOf);
  const existing = new Set((await q<{ filename: string }>("SELECT m.filename FROM vehicle_photos p JOIN media m ON m.id=p.media_id WHERE p.vehicle_id=$1", [v.id])).map((r) => r.filename));

  console.log(`${v.year} ${v.name} (${slug}, ${v.is_active ? "published" : "not published"}): ${files.length} files, ${items.length - keep.length} duplicates removed`);
  for (const x of items.filter((i) => i.dupOf)) console.log(`  duplicate: ${x.file} (same picture as ${x.dupOf}; larger copy kept)`);
  const small = keep.filter((x) => x.width < MIN_WIDTH);
  for (const x of small) console.log(`  LOW RESOLUTION: ${x.file} is ${x.width}×${x.height}px (want ≥ ${MIN_WIDTH}px wide). Please supply the original.`);
  if (dry) { for (const x of keep) { const p = parseName(x.file); console.log(`  would import ${x.file} → ${p.category}: "${p.description}" ${x.width}×${x.height}`); } return 0; }

  if (replace) {
    const old = await q<{ id: string; media_id: string; storage_key: string }>("SELECT p.id, p.media_id, m.storage_key FROM vehicle_photos p JOIN media m ON m.id=p.media_id WHERE p.vehicle_id=$1", [v.id]);
    for (const o of old) { await q("DELETE FROM vehicle_photos WHERE id=$1", [o.id]); await q("DELETE FROM media WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM vehicle_photos WHERE media_id=$1)", [o.media_id]); await deletePublicImageFiles(o.storage_key); }
    existing.clear();
    console.log(`  removed ${old.length} existing photos (--replace)`);
  }
  let order = (await one<{ n: number }>("SELECT coalesce(max(sort_order),0)::int n FROM vehicle_photos WHERE vehicle_id=$1", [v.id]))?.n ?? 0;
  let added = 0;
  for (const x of keep) {
    if (existing.has(x.file)) { console.log(`  already imported: ${x.file}`); continue; }
    const p = parseName(x.file);
    // Files named …-ai-generated-… are AI images the owner chose to publish: labelled as such everywhere they appear.
    const ai = /(^|[-_ ])ai[-_ ]generated([-_ .]|$)/i.test(x.file);
    const what = (p.description.replace(/\bai generated\b/i, "").trim() || "").toLowerCase();
    const alt = ai ? `AI-generated image of the ${v.year} ${v.name}${what ? `: ${what}` : ""}` : `${v.year} ${v.name}${what ? `: ${what}` : ""}`;
    const m = await savePublicImage(new File([new Uint8Array(x.buf)], x.file), alt, ai ? "AI-generated image (supplied by owner)" : "Owner photo", { keepOriginal: true });
    await q("INSERT INTO vehicle_photos(vehicle_id, media_id, category, alt, sort_order, phash) VALUES ($1,$2,$3,$4,$5,$6)", [v.id, m.id, p.category, alt, ++order, hashToHex(x.hash)]);
    added++;
    console.log(`  imported ${x.file} → ${p.category}, alt "${alt}"`);
  }
  console.log(`Done: ${added} imported. Publishing status unchanged (${v.is_active ? "published" : "not published"}).`);
  return added;
}

async function main() {
  const args = process.argv.slice(2);
  const [slug, dir] = args.filter((a) => !a.startsWith("--"));
  if (!slug || !dir) { console.error("Usage: npm run photos:import -- <vehicle-slug> <folder> [--dry-run] [--replace]"); process.exit(2); }
  const { pool } = await import("../src/lib/db");
  try { await importPhotos(slug, dir, { dry: args.includes("--dry-run"), replace: args.includes("--replace") }); }
  finally { await pool.end(); }
}

if (process.argv[1]?.endsWith("import-photos.ts")) main().catch((e) => { console.error(e); process.exit(1); });
