import { getFile, isNotFound } from "@/lib/storage";

const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** Serves PUBLIC website images only (storage/public). Private documents use /api/files/[id]. */
export async function GET(_: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  const path = key.join("/");
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (!TYPES[ext] || !/^[a-z0-9/_-]+\.[a-z0-9]+$/i.test(path)) return new Response("Not found", { status: 404 });
  try {
    const buf = await getFile(`public/${path}`).catch((e) => {
      const base = path.match(/^(.+)-(?:480|960|1600)w\.webp$/);
      if (base && isNotFound(e)) return getFile(`public/${base[1]}.webp`);
      throw e;
    });
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": TYPES[ext], "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    if (isNotFound(e)) return new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
    // Storage outage: never let a CDN cache this as a permanent miss.
    console.error("media read failed", (e as Error).message);
    return new Response("Temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } });
  }
}
