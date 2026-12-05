import "server-only";
import sharp, { type OutputInfo } from "sharp";
import { one } from "./db";
import { deleteFile, newKey, putFile, sniff } from "./storage";
import { AdminInputErrorLike } from "./errors";
import { IMAGE_VARIANT_WIDTHS, variantKey } from "./image-variants";

// Small-server settings: no libvips operation cache (saves up to ~50 MB) and one worker thread (1 vCPU).
sharp.cache(false);
sharp.concurrency(1);

/** Validate, strip metadata (incl. GPS), resize and store a PUBLIC image. Returns the media row id. */
export async function savePublicImage(file: File, alt: string, credit?: string, opts?: { keepOriginal?: boolean }): Promise<{ id: string; storage_key: string }> {
  if (file.size > 11 * 1024 * 1024) throw new AdminInputErrorLike("Images must be 11 MB or smaller.");
  const buf = Buffer.from(await file.arrayBuffer());
  const t = sniff(buf);
  if (!t || !t.mime.startsWith("image/")) throw new AdminInputErrorLike("Please upload a JPG, PNG, WEBP or HEIC image.");
  let out: Buffer, info: OutputInfo;
  try {
    ({ data: out, info } = await sharp(buf, { failOn: "error" }).rotate().resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true }));
  } catch {
    throw new AdminInputErrorLike("This image couldn't be processed. Try exporting it as JPG.");
  }
  const key = newKey("public", "webp");
  await putFile(key, out);
  // High-resolution archive copy (private, never served). Re-encoded so GPS/camera metadata is not kept.
  let originalKey: string | null = null;
  if (opts?.keepOriginal) {
    try {
      originalKey = newKey("private", "jpg");
      await putFile(originalKey, await sharp(buf).rotate().jpeg({ quality: 92, mozjpeg: true }).toBuffer());
    } catch { originalKey = null; }
  }
  // Responsive copies are made ONCE here, so pages never resize images at request time
  // (on-the-fly resizing can exhaust memory on a 1 GB server). Widths >= the original fall back to it.
  for (const w of IMAGE_VARIANT_WIDTHS) {
    if (w >= info.width) continue;
    try {
      await putFile(variantKey(key, w), await sharp(out).resize({ width: w }).webp({ quality: 80 }).toBuffer());
    } catch { /* a missing copy is served from the original by /media */ }
  }
  const row = await one<{ id: string; storage_key: string }>("INSERT INTO media(filename, storage_key, mime, width, height, bytes, alt, credit, original_key) VALUES ($1,$2,'image/webp',$3,$4,$5,$6,$7,$8) RETURNING id, storage_key",
    [file.name.slice(0, 200), key, info.width, info.height, out.length, alt.slice(0, 300), credit ?? null, originalKey]);
  return row!;
}

/** Deletes a public image and its responsive copies. */
export async function deletePublicImageFiles(key: string, originalKey?: string | null) {
  await deleteFile(key);
  if (originalKey) await deleteFile(originalKey);
  for (const w of IMAGE_VARIANT_WIDTHS) await deleteFile(variantKey(key, w));
}
