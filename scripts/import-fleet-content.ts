/**
 * Applies the owner's committed listing content to the database. Runs on every staging deploy; safe to run again.
 *
 *   npx tsx --conditions=react-server scripts/import-fleet-content.ts [--dry-run]
 *
 *   content/fleet/<vehicle-slug>/listing.json   description, specs, amenities, equipment, rating, visibility
 *   content/fleet/<vehicle-slug>/photos/        the owner's photos, named NN-category-description.jpg (see import-photos.ts)
 *   content/business/about.json                 page copy keyed like content_blocks ("about.body", …)
 *
 * Each file version is applied ONCE (its hash is recorded in content_imports). A record the owner edited in the
 * dashboard after the last import is never overwritten: the script reports it and leaves it alone.
 * Pricing, availability, fees, deposits, insurance and cancellation terms are never touched: they stay
 * dashboard-only. Photos go through the normal pipeline (metadata stripped, resized, stored in the site's own storage).
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadEnv } from "./env";

loadEnv();

const ROOT = path.resolve(import.meta.dirname, "..", "content");

/** Text fields a listing file may set. Anything else in the file is ignored (keys starting with "_" are notes). */
const VEHICLE_FIELDS = ["name", "model", "vehicle_class", "length_ft", "sleeps", "seatbelts", "tagline", "description", "specs", "amenities",
  "included_equipment", "marketplace_ratings", "marketplace_reviews", "seo_title", "seo_description"] as const;
const JSON_FIELDS = new Set(["specs", "amenities", "included_equipment", "marketplace_ratings", "marketplace_reviews"]);

export type Rating = { source: string; score: number; count: number; asOf: string };
export function validRating(r: unknown): r is Rating {
  const x = r as Rating;
  return !!x && typeof x.source === "string" && x.source.length > 0 && typeof x.score === "number" && x.score >= 0 && x.score <= 5
    && Number.isInteger(x.count) && x.count > 0 && /^\d{4}-\d{2}-\d{2}$/.test(x.asOf);
}

export type Review = { source: string; author: string; date: string; rating: number; text: string };
/** A quoted review: named source, first name + initial only, a date, 1-5 stars and the text. */
export function validReview(r: unknown): r is Review {
  const x = r as Review;
  return !!x && typeof x.source === "string" && x.source.length > 0 && typeof x.author === "string" && /^\S+( \S\.)?$/.test(x.author)
    && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && Number.isInteger(x.rating) && x.rating >= 1 && x.rating <= 5 && typeof x.text === "string" && x.text.trim().length > 0;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

async function main() {
  const dry = process.argv.includes("--dry-run");
  const { q, one, pool } = await import("../src/lib/db");
  const { importPhotos } = await import("./import-photos");
  /** Whether this file version should be applied to a record last changed at `updatedAt`. */
  const decide = async (key: string, hash: string, updatedAt: Date | null) => {
    const prev = await one<{ hash: string; applied_at: Date }>("SELECT hash, applied_at FROM content_imports WHERE key=$1", [key]);
    if (prev?.hash === hash) return "unchanged" as const;
    if (prev && updatedAt && updatedAt > prev.applied_at) return "edited" as const;
    return "apply" as const;
  };
  const record = (key: string, hash: string) =>
    q("INSERT INTO content_imports(key, hash, applied_at) VALUES ($1,$2,clock_timestamp()) ON CONFLICT (key) DO UPDATE SET hash=$2, applied_at=clock_timestamp()", [key, hash]);

  try {
    const fleetDir = path.join(ROOT, "fleet");
    for (const slug of existsSync(fleetDir) ? readdirSync(fleetDir).sort() : []) {
      const dir = path.join(fleetDir, slug);
      const v = await one<{ id: string; updated_at: Date }>("SELECT id, updated_at FROM vehicles WHERE slug=$1", [slug]);
      if (!v) { console.warn(`! ${slug}: no RV with this slug in the database; skipped`); continue; }
      const file = path.join(dir, "listing.json");
      if (existsSync(file)) {
        const raw = readFileSync(file, "utf8"), key = `fleet:${slug}`, hash = sha(raw);
        const data = JSON.parse(raw) as Record<string, unknown>;
        for (const r of (data.marketplace_ratings ?? []) as unknown[]) if (!validRating(r)) throw new Error(`${slug}: each marketplace_ratings entry must be { source, score 0-5, count > 0, asOf YYYY-MM-DD }`);
        for (const r of (data.marketplace_reviews ?? []) as unknown[]) if (!validReview(r)) throw new Error(`${slug}: each marketplace_reviews entry must be { source, author "First L.", date, rating 1-5, text }`);
        const what = await decide(key, hash, v.updated_at);
        if (what === "unchanged") console.log(`= ${slug}: listing text already up to date`);
        else if (what === "edited") console.warn(`! ${slug}: edited in the dashboard since the last import; the new listing file was NOT applied`);
        else {
          const sets: string[] = [], vals: unknown[] = [v.id];
          for (const f of VEHICLE_FIELDS) if (f in data) { vals.push(JSON_FIELDS.has(f) ? JSON.stringify(data[f]) : data[f]); sets.push(`${f}=$${vals.length}`); }
          if (typeof data.visible === "boolean") sets.push(`is_active=${data.visible}`);
          if (dry) console.log(`~ ${slug}: would set ${sets.map((s) => s.split("=")[0]).join(", ")}`);
          else {
            await q(`UPDATE vehicles SET ${[...sets, "updated_at=now()"].join(", ")} WHERE id=$1`, vals);
            await record(key, hash);
            console.log(`✓ ${slug}: listing text applied (${sets.length} fields)`);
          }
        }
      }
      const photos = path.join(dir, "photos");
      if (existsSync(photos)) await importPhotos(slug, photos, { dry });
    }

    const biz = path.join(ROOT, "business");
    for (const f of existsSync(biz) ? readdirSync(biz).filter((x) => x.endsWith(".json")).sort() : []) {
      const data = JSON.parse(readFileSync(path.join(biz, f), "utf8")) as Record<string, string>;
      for (const [k, val] of Object.entries(data)) {
        if (k.startsWith("_")) continue;
        const key = `block:${k}`, hash = sha(val);
        const cur = await one<{ updated_at: Date }>("SELECT updated_at FROM content_blocks WHERE key=$1", [k]);
        const what = await decide(key, hash, cur?.updated_at ?? null);
        if (what === "unchanged") { console.log(`= ${k}: already up to date`); continue; }
        if (what === "edited") { console.warn(`! ${k}: edited in the dashboard since the last import; NOT overwritten`); continue; }
        if (dry) { console.log(`~ ${k}: would update`); continue; }
        await q("INSERT INTO content_blocks(key, value, updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=now()", [k, val]);
        await record(key, hash);
        console.log(`✓ ${k}: applied`);
      }
    }
  } finally { await pool.end(); }
}

if (process.argv[1]?.endsWith("import-fleet-content.ts")) main().catch((e) => { console.error(e); process.exit(1); });
