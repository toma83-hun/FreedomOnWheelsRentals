import "server-only";
import sharp, { type OutputInfo } from "sharp";
import { one } from "./db";
import { newKey, putFile, sniff } from "./storage";
import { AdminInputErrorLike } from "./errors";

/** Validate, strip metadata (incl. GPS), resize and store a PUBLIC image. Returns the media row id. */
export async function savePublicImage(file: File, alt: string, credit?: string): Promise<{ id: string; storage_key: string }> {
  if (file.size > 25 * 1024 * 1024) throw new AdminInputErrorLike("Images must be 25 MB or smaller.");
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
  const row = await one<{ id: string; storage_key: string }>("INSERT INTO media(filename, storage_key, mime, width, height, bytes, alt, credit) VALUES ($1,$2,'image/webp',$3,$4,$5,$6,$7) RETURNING id, storage_key",
    [file.name.slice(0, 200), key, info.width, info.height, out.length, alt.slice(0, 300), credit ?? null]);
  return row!;
}
