"use client";
import { useActionState, useEffect, useState } from "react";
import { updateProfile, deleteMyAccount, pay, cancelMyBooking, uploadDocument } from "./actions";
import { FileInput } from "@/components/file-input";

export function ProfileForm({ name, phone, marketing }: { name: string; phone: string; marketing: boolean }) {
  const [s, a, p] = useActionState(updateProfile, null);
  return (
    <form action={a} className="mt-4 space-y-3">
      <div><label className="label" htmlFor="pname">Name</label><input className="input" id="pname" name="name" defaultValue={name} required /></div>
      <div><label className="label" htmlFor="pphone">Phone</label><input className="input" id="pphone" name="phone" defaultValue={phone} type="tel" /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="marketing" defaultChecked={marketing} className="h-5 w-5 accent-forest-800" />Email me travel ideas & offers</label>
      {s?.error && <p className="text-sm text-red-700">{s.error}</p>}{s?.ok && <p className="text-sm text-emerald-700">Saved.</p>}
      <button className="btn btn-dark" disabled={p}>Save</button>
    </form>
  );
}

export function DeleteAccountForm() {
  const [s, a, p] = useActionState(deleteMyAccount, null);
  return (
    <details className="mt-4"><summary className="cursor-pointer text-sm text-red-700">Delete my account</summary>
      <form action={a} className="mt-3 space-y-2"><p className="text-xs text-muted">This removes your personal information and uploaded documents. Booking and payment records are kept in de-identified form for accounting.</p>
        <input className="input" name="confirm" placeholder="Type DELETE" aria-label="Type DELETE to confirm" />{s?.error && <p className="text-sm text-red-700">{s.error}</p>}
        <button className="btn bg-red-700 text-white" disabled={p}>Permanently delete</button></form>
    </details>
  );
}

const b64 = (s: string) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

export function PushToggle({ vapid }: { vapid: string }) {
  const [state, setState] = useState<"unsupported" | "off" | "on" | "denied" | "loading">("loading");
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !vapid) { setState("unsupported"); return; }
    if (Notification.permission === "denied") { setState("denied"); return; }
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setState(s ? "on" : "off"));
  }, [vapid]);
  async function enable() {
    setState("loading");
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { setState("denied"); return; }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(vapid) });
    await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub) });
    setState("on");
  }
  async function disable() {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await fetch("/api/push/subscribe", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
    setState("off");
  }
  if (state === "unsupported") return <p className="text-sm text-muted">Push notifications aren't available on this device/browser{vapid ? "" : " yet"}. On iPhone, install the app to your Home Screen first. Email updates are always on.</p>;
  if (state === "denied") return <p className="text-sm text-muted">Notifications are blocked in your browser settings.</p>;
  if (state === "on") return <button type="button" className="btn btn-ghost" onClick={disable}>✓ On — turn off</button>;
  return <button type="button" className="btn btn-dark" disabled={state === "loading"} onClick={enable}>Turn on notifications</button>;
}

export function PayButton({ bookingId, purpose, label, primary = true }: { bookingId: string; purpose: string; label: string; primary?: boolean }) {
  const [s, a, p] = useActionState(pay, null);
  return (
    <form action={a}>
      <input type="hidden" name="bookingId" value={bookingId} /><input type="hidden" name="purpose" value={purpose} />
      <button className={`btn ${primary ? "btn-primary" : "btn-dark"} w-full sm:w-auto`} disabled={p}>{p ? "Opening secure checkout…" : label}</button>
      {s?.error && <p role="alert" className="mt-2 text-sm text-red-700">{s.error}</p>}
    </form>
  );
}

export function CancelForm({ bookingId }: { bookingId: string }) {
  const [s, a, p] = useActionState(cancelMyBooking, null);
  if (s?.ok) return <p className="text-sm text-emerald-700">Your booking was cancelled. We'll process any refund due under the cancellation policy.</p>;
  return (
    <details><summary className="cursor-pointer text-sm text-red-700">Cancel this booking</summary>
      <form action={a} className="mt-3 space-y-2"><input type="hidden" name="bookingId" value={bookingId} />
        <textarea className="input" name="reason" placeholder="Reason (optional)" aria-label="Reason" />
        {s?.error && <p className="text-sm text-red-700">{s.error}</p>}
        <button className="btn bg-red-700 text-white" disabled={p}>Confirm cancellation</button></form>
    </details>
  );
}

export function UploadForm({ bookingId }: { bookingId: string }) {
  const [s, a, p] = useActionState(uploadDocument, null);
  return (
    <form action={a} className="space-y-3">
      <input type="hidden" name="bookingId" value={bookingId} />
      <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
        <select name="kind" className="input" aria-label="Document type" defaultValue="drivers_license"><option value="drivers_license">Driver's license</option><option value="insurance">Proof of insurance</option><option value="other">Other</option></select>
        <FileInput maxFileBytes={10 * 1024 * 1024} name="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" capture="environment" className="input" required aria-label="File" />
      </div>
      {s?.error && <p role="alert" className="text-sm text-red-700">{s.error}</p>}{s?.ok && <p className="text-sm text-emerald-700">Uploaded securely.</p>}
      <button className="btn btn-dark" disabled={p}>{p ? "Uploading…" : "Upload"}</button>
      <p className="text-xs text-muted">Files are stored privately and only visible to you and the owner. Max 10 MB.</p>
    </form>
  );
}
