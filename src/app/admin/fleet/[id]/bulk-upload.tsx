"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { uploadOnePhoto } from "../actions";

const LIMIT = 11 * 1024 * 1024; // the server's per-file limit

/** Shrinks an oversized photo in the browser (longest side 4,000 px) so it fits the upload limit. Returns the original on failure. */
async function fit(file: File): Promise<File> {
  if (file.size <= LIMIT || !file.type.startsWith("image/") || typeof createImageBitmap !== "function") return file;
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 4000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    return blob && blob.size <= LIMIT ? new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file;
  } catch { return file; }
}

/** Upload a whole folder of photos: one file per request, in name order, with progress and duplicate skipping. */
export function BulkPhotoUpload({ vehicleId }: { vehicleId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [authorized, setAuthorized] = useState(false);
  const [category, setCategory] = useState("other");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState({ added: 0, duplicate: 0, errors: [] as string[], n: 0 });
  const [over, setOver] = useState(false);

  const take = (list: FileList | File[] | null) => {
    const imgs = Array.from(list ?? []).filter((f) => /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name) || f.type.startsWith("image/"));
    setFiles(imgs.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })));
    setDone({ added: 0, duplicate: 0, errors: [], n: 0 });
  };

  async function run() {
    setBusy(true);
    const res = { added: 0, duplicate: 0, errors: [] as string[], n: 0 };
    for (const f of files) {
      const fd = new FormData();
      fd.set("id", vehicleId); fd.set("category", category); fd.set("authorized", authorized ? "yes" : "");
      fd.set("photo", await fit(f));
      try {
        const r = await uploadOnePhoto(fd);
        if (r.status === "added") res.added++; else if (r.status === "duplicate") res.duplicate++; else res.errors.push(`${f.name}: ${r.message ?? "failed"}`);
      } catch { res.errors.push(`${f.name}: upload interrupted`); }
      res.n++; setDone({ ...res, errors: [...res.errors] });
    }
    setBusy(false); setFiles([]);
    router.refresh();
  }

  const pct = files.length ? Math.round((done.n / files.length) * 100) : 0;
  return (
    <div className="space-y-3 rounded-xl border-2 border-dashed border-sand-300 bg-white p-4" data-testid="bulk-upload"
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }} style={over ? { borderColor: "var(--color-forest-600)" } : undefined}>
      <p className="font-semibold text-forest-900">Add many photos at once</p>
      <p className="text-xs text-muted">Choose a whole folder or select all the photos (any number). They upload one by one in file-name order, so the first file becomes the cover if the gallery is empty. Pictures already in the gallery are skipped automatically.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost !min-h-10 text-sm" onClick={() => input.current?.click()} disabled={busy}>Select photos</button>
        <button type="button" className="btn btn-ghost !min-h-10 text-sm" onClick={() => folder.current?.click()} disabled={busy}>Choose folder</button>
        <input ref={input} type="file" multiple accept="image/*,.heic,.heif" className="hidden" onChange={(e) => take(e.currentTarget.files)} aria-label="Photos" />
        <input ref={folder} type="file" multiple webkitdirectory="" className="hidden" onChange={(e) => take(e.currentTarget.files)} aria-label="Photo folder" />
      </div>
      {files.length > 0 && (
        <>
          <p className="text-sm">{files.length} photo{files.length > 1 ? "s" : ""} ready{files.length > 1 ? `: ${files[0].name} … ${files[files.length - 1].name}` : `: ${files[0].name}`}</p>
          <label className="block text-sm"><span className="label">Gallery section for this batch</span>
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value)} disabled={busy}><option value="other">Mixed: sort later</option><option value="exterior">Exterior</option><option value="interior">Interior</option><option value="amenity">Amenities</option></select></label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={authorized} onChange={(e) => setAuthorized(e.target.checked)} disabled={busy} />I own these photos or have permission to use them</label>
          <button type="button" className="btn btn-dark w-full sm:w-auto" disabled={!authorized || busy} onClick={run}>{busy ? `Uploading ${done.n + 1} of ${files.length}…` : `Upload ${files.length} photo${files.length > 1 ? "s" : ""}`}</button>
        </>
      )}
      {(busy || done.n > 0) && (
        <div role="status" aria-live="polite">
          {busy && <div className="h-2 overflow-hidden rounded-full bg-sand-100"><div className="h-full bg-forest-700 transition-all" style={{ width: `${pct}%` }} /></div>}
          {!busy && <p className="text-sm text-forest-900" data-testid="bulk-result">{done.added} added{done.duplicate ? `, ${done.duplicate} already in the gallery (skipped)` : ""}{done.errors.length ? `, ${done.errors.length} failed` : ""}.</p>}
          {done.errors.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs text-red-700">{done.errors.slice(0, 10).map((e) => <li key={e}>{e}</li>)}</ul>}
        </div>
      )}
    </div>
  );
}
