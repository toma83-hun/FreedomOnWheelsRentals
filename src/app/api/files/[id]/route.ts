import { getSession, adminOrNull } from "@/lib/auth";
import { one } from "@/lib/db";
import { getFile, isNotFound } from "@/lib/storage";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** Private document download: only the document's owner or an MFA-verified admin. Never cached. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const s = await getSession();
  if (!s) return new Response("Unauthorized", { status: 401 });
  const d = await one<{ user_id: string; storage_key: string; mime: string; filename: string }>("SELECT user_id, storage_key, mime, filename FROM documents WHERE id=$1", [id]);
  const admin = await adminOrNull();
  if (!d || (d.user_id !== s.user.id && !admin)) return new Response("Not found", { status: 404 });
  if (admin && d.user_id !== s.user.id) await audit(admin.id, "document.view", "document", id);
  let buf: Buffer;
  try { buf = await getFile(d.storage_key); }
  catch (e) {
    if (isNotFound(e)) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    console.error("document read failed", (e as Error).message);
    return new Response("Temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } });
  }
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": d.mime,
      "Content-Disposition": `inline; filename="${d.filename.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
