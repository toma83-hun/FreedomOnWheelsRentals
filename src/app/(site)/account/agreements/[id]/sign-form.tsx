"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { sign } from "../../actions";

export function SignForm({ agreementId, hash, defaultName }: { agreementId: string; hash: string; defaultName: string }) {
  const [s, action, pending] = useActionState(sign, null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [data, setData] = useState("");
  const [ua, setUa] = useState("");
  useEffect(() => {
    setUa(navigator.userAgent);
    const c = canvas.current!;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio; c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio); ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.strokeStyle = "#16291f";
    let drawing = false;
    const pos = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const down = (e: PointerEvent) => { drawing = true; c.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); };
    const move = (e: PointerEvent) => { if (!drawing) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); };
    const up = () => { if (!drawing) return; drawing = false; setData(c.toDataURL("image/png")); };
    c.addEventListener("pointerdown", down); c.addEventListener("pointermove", move); c.addEventListener("pointerup", up); c.addEventListener("pointerleave", up);
    return () => { c.removeEventListener("pointerdown", down); c.removeEventListener("pointermove", move); c.removeEventListener("pointerup", up); c.removeEventListener("pointerleave", up); };
  }, []);
  const clear = () => { const c = canvas.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setData(""); };
  return (
    <form action={action} className="card mt-6 space-y-4 p-6">
      <input type="hidden" name="agreementId" value={agreementId} /><input type="hidden" name="hash" value={hash} /><input type="hidden" name="signature" value={data} /><input type="hidden" name="ua" value={ua} />
      <div><label className="label" htmlFor="sname">Full legal name</label><input className="input" id="sname" name="name" defaultValue={defaultName} required autoComplete="name" /></div>
      <div>
        <span className="label">Draw your signature</span>
        <canvas ref={canvas} className="h-40 w-full touch-none rounded-xl border-2 border-dashed border-sand-300 bg-white" aria-label="Signature pad" />
        <button type="button" onClick={clear} className="mt-1 text-sm text-forest-800 underline">Clear</button>
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" required className="mt-0.5 h-5 w-5 accent-forest-800" /><span>I have read this agreement. I agree to sign electronically and that my electronic signature is legally binding, the same as a handwritten signature.</span></label>
      {s?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}</p>}
      <button className="btn btn-primary w-full" disabled={pending || !data}>{pending ? "Signing…" : "Sign agreement"}</button>
    </form>
  );
}
