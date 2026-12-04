/**
 * Storage drivers: the same contract for "local" (VPS disk) and "s3" (Cloudflare R2 on Cloud Run).
 * The s3 suite runs when S3_TEST_ENDPOINT is set, e.g. against a local S3 emulator:
 *   docker run -d -p 9100:9100 --entrypoint rclone rclone/rclone:1.76 serve s3 --addr :9100 \
 *     --auth-key testkey,testsecret0000000000 /data     (then create /data/fow-files)
 *   S3_TEST_ENDPOINT=http://127.0.0.1:9100 S3_TEST_ACCESS_KEY_ID=testkey S3_TEST_SECRET_ACCESS_KEY=testsecret0000000000 \
 *     S3_TEST_BUCKET=fow-files npm test
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deleteFile, getFile, isNotFound, newKey, putFile } from "@/lib/storage";

const S3 = process.env.S3_TEST_ENDPOINT
  ? {
      STORAGE_DRIVER: "s3",
      S3_ENDPOINT: process.env.S3_TEST_ENDPOINT,
      S3_BUCKET: process.env.S3_TEST_BUCKET ?? "fow-files",
      S3_ACCESS_KEY_ID: process.env.S3_TEST_ACCESS_KEY_ID ?? "",
      S3_SECRET_ACCESS_KEY: process.env.S3_TEST_SECRET_ACCESS_KEY ?? "",
      S3_REGION: process.env.S3_TEST_REGION ?? "auto",
    }
  : null;

function contract(name: string, setup: () => Promise<Record<string, string>>, skip = false) {
  describe.skipIf(skip)(`storage driver: ${name}`, () => {
    const saved: Record<string, string | undefined> = {};
    beforeAll(async () => {
      const env = await setup();
      for (const [k, v] of Object.entries(env)) { saved[k] = process.env[k]; process.env[k] = v; }
    });
    afterAll(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });

    it("stores, reads back byte-identical binary data, and deletes", async () => {
      const key = newKey("private", "pdf");
      const data = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.from(Array.from({ length: 70_000 }, (_, i) => i % 256))]);
      await putFile(key, data);
      expect((await getFile(key)).equals(data)).toBe(true);
      await deleteFile(key);
      await expect(getFile(key)).rejects.toSatisfy(isNotFound);
    });

    it("reports a missing object as not-found (so routes return 404, not 500/503)", async () => {
      await expect(getFile(newKey("public", "webp"))).rejects.toSatisfy(isNotFound);
    });

    it("deleting a missing object is not an error", async () => {
      await expect(deleteFile(newKey("public", "webp"))).resolves.toBeUndefined();
    });

    it("overwrites an existing key", async () => {
      const key = newKey("public", "webp");
      await putFile(key, Buffer.from("first"));
      await putFile(key, Buffer.from("second"));
      expect((await getFile(key)).toString()).toBe("second");
      await deleteFile(key);
    });

    it("rejects path traversal and keys outside public/ and private/", async () => {
      for (const bad of ["../etc/passwd", "public/../private/x.pdf", "other/x.pdf", "public/x", "/public/a.webp", "public/a b.webp"]) {
        await expect(putFile(bad, Buffer.from("x"))).rejects.toThrow("bad storage key");
        await expect(getFile(bad)).rejects.toThrow("bad storage key");
      }
    });
  });
}

let tmp = "";
contract("local", async () => {
  tmp = await mkdtemp(join(tmpdir(), "fow-storage-"));
  return { STORAGE_DRIVER: "local", STORAGE_DIR: tmp };
});
afterAll(async () => { if (tmp) await rm(tmp, { recursive: true, force: true }); });

contract("s3 (R2-compatible)", async () => S3 as Record<string, string>, !S3);

describe.skipIf(!S3)("storage driver: s3 failure handling", () => {
  it("wrong credentials fail loudly (never treated as not-found)", async () => {
    const saved = { ...process.env };
    Object.assign(process.env, S3, { S3_SECRET_ACCESS_KEY: "wrong-secret-wrong-secret" });
    // The client is cached per process; load a fresh module instance for this check.
    const { vi } = await import("vitest");
    vi.resetModules();
    const fresh = await import("@/lib/storage");
    const err = await fresh.getFile(fresh.newKey("public", "webp")).catch((e) => e);
    expect(fresh.isNotFound(err)).toBe(false);
    expect(String(err.message)).toMatch(/HTTP 403/);
    process.env = saved;
    vi.resetModules();
  });
});
