import { getFile } from "@/lib/storage";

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
      if (base) return getFile(`public/${base[1]}.webp`);
      throw e;
    });
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": TYPES[ext], "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
