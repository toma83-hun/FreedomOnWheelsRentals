import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";

/**
 * File storage abstraction. Two drivers, selected by STORAGE_DRIVER:
 *
 *  "local" (default; VPS): files on disk under STORAGE_DIR, on a persistent volume backed up nightly.
 *  "s3"    (Cloud Run): one PRIVATE S3-compatible bucket, e.g. Cloudflare R2. Needed where the server's disk
 *          is temporary (Cloud Run instances are discarded when they scale to zero).
 *
 * Keys look like public/2026/12/<uuid>.webp or private/2026/12/<uuid>.pdf in both drivers:
 *   public/...   website and fleet images, served by /media/[key] with long cache headers
 *   private/...  customer documents, served only by /api/files/[id] after an authorization check (no-store)
 * The bucket itself is never public: every read goes through a route handler, exactly like the local driver.
 */

export class StorageNotFound extends Error {
  code = "ENOENT" as const;
  constructor(key: string) { super(`storage: not found: ${key}`); }
}

const driver = () => (process.env.STORAGE_DRIVER ?? "local").toLowerCase();

export function validateKey(key: string) {
  if (!/^(public|private)\/[a-z0-9/_-]+\.[a-z0-9]+$/i.test(key) || key.includes("..")) throw new Error("bad storage key");
  return key;
}
export function newKey(scope: "public" | "private", ext: string) {
  const d = new Date();
  return `${scope}/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.${ext}`;
}

// ---------------------------------------------------------------- local driver
const root = () => resolve(process.env.STORAGE_DIR ?? "./storage");
const pathFor = (key: string) => join(root(), validateKey(key));

const local = {
  async put(key: string, data: Buffer) {
    const p = pathFor(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data, { mode: 0o600 });
  },
  async get(key: string) {
    try { return await readFile(pathFor(key)); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new StorageNotFound(key); throw e; }
  },
  async del(key: string) { await unlink(pathFor(key)).catch(() => {}); },
};

// ---------------------------------------------------------------- s3 driver (Cloudflare R2, AWS S3, MinIO...)
let client: { aws: AwsClient; base: string } | null = null;
function s3() {
  if (client) return client;
  const endpoint = process.env.S3_ENDPOINT, bucket = process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID, secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("STORAGE_DRIVER=s3 needs S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY");
  }
  // Path-style URLs (endpoint/bucket/key) work with R2, MinIO and S3. R2's region is "auto".
  const aws = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: process.env.S3_REGION ?? "auto", retries: 2 });
  client = { aws, base: `${endpoint.replace(/\/+$/, "")}/${encodeURIComponent(bucket)}` };
  return client;
}
const objectUrl = (key: string) => `${s3().base}/${validateKey(key).split("/").map(encodeURIComponent).join("/")}`;
const timeout = () => AbortSignal.timeout(Number(process.env.S3_TIMEOUT_MS) || 20_000);

async function s3fail(op: string, key: string, r: Response): Promise<never> {
  const body = (await r.text().catch(() => "")).slice(0, 300);
  throw new Error(`storage: ${op} ${key} failed: HTTP ${r.status} ${body}`);
}

const remote = {
  async put(key: string, data: Buffer) {
    const r = await s3().aws.fetch(objectUrl(key), {
      method: "PUT",
      body: new Uint8Array(data),
      headers: { "content-type": "application/octet-stream", "content-length": String(data.length) },
      signal: timeout(),
    });
    if (!r.ok) await s3fail("put", key, r);
  },
  async get(key: string) {
    const r = await s3().aws.fetch(objectUrl(key), { signal: timeout() });
    if (r.status === 404) throw new StorageNotFound(key);
    if (!r.ok) await s3fail("get", key, r);
    return Buffer.from(await r.arrayBuffer());
  },
  async del(key: string) {
    const r = await s3().aws.fetch(objectUrl(key), { method: "DELETE", signal: timeout() });
    if (!r.ok && r.status !== 404) await s3fail("delete", key, r);
  },
};

const impl = () => (driver() === "s3" ? remote : local);

export async function putFile(key: string, data: Buffer) { await impl().put(key, data); }
/** Throws StorageNotFound (code "ENOENT") when the object does not exist, in both drivers. */
export async function getFile(key: string) { return impl().get(key); }
export async function deleteFile(key: string) { await impl().del(key); }
export const isNotFound = (e: unknown) => e instanceof StorageNotFound || (e as { code?: string })?.code === "ENOENT";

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
