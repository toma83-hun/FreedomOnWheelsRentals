import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";

/**
 * File storage abstraction. "local" driver keeps files on disk under STORAGE_DIR:
 *   STORAGE_DIR/public/...   website & fleet images (served by /media/[key] with long cache)
 *   STORAGE_DIR/private/...  customer documents (served only by /api/files/[id] after authorization, no-store)
 * Neither folder is inside /public, so nothing is reachable without going through a route handler.
 * Production on a VPS uses the same driver on a persistent volume (backed up nightly). An S3/R2 driver can
 * implement the same three functions.
 */
const root = () => resolve(process.env.STORAGE_DIR ?? "./storage");

function pathFor(key: string) {
  if (!/^(public|private)\/[a-z0-9/_-]+\.[a-z0-9]+$/i.test(key) || key.includes("..")) throw new Error("bad storage key");
  return join(root(), key);
}
export function newKey(scope: "public" | "private", ext: string) {
  const d = new Date();
  return `${scope}/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.${ext}`;
}
export async function putFile(key: string, data: Buffer) {
  const p = pathFor(key);
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, data, { mode: 0o600 });
}
export async function getFile(key: string) {
  return readFile(pathFor(key));
}
export async function deleteFile(key: string) {
  await unlink(pathFor(key)).catch(() => {});
}

/** Detect real file type from magic bytes — never trust the browser-supplied MIME type or extension. */
export function sniff(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (buf.subarray(0, 5).toString() === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  if (buf.subarray(4, 8).toString() === "ftyp" && /heic|heix|mif1|heif/.test(buf.subarray(8, 12).toString())) return { mime: "image/heic", ext: "heic" };
  return null;
}
