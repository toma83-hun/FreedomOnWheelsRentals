/* Owner view of email outcomes (booking page, inquiries, dashboard). "Accepted by provider" is the strongest signal
 * the app gets from SMTP; it is not proof the message reached the inbox. */
import { q } from "@/lib/db";
import { resendEmailAction } from "./email-actions";

export type EmailRow = { id: string; audience: string; to_address: string | null; subject: string; status: string; error: string | null; created_at: string };

export const EMAIL_STATUS_TEXT: Record<string, string> = {
  sent: "Accepted by email provider",
  failed: "Failed",
  skipped: "Not sent: no email provider connected",
};

export async function bookingEmails(bookingId: string) {
  return q<EmailRow>("SELECT id, audience, to_address, subject, status, error, created_at FROM notifications WHERE booking_id=$1 AND channel='email' ORDER BY created_at DESC", [bookingId]);
}

export function EmailStatus({ status }: { status: string }) {
  const cls = status === "sent" ? "bg-emerald-100 text-emerald-900" : status === "failed" ? "bg-red-100 text-red-900" : "bg-amber-100 text-amber-900";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{EMAIL_STATUS_TEXT[status] ?? status}</span>;
}

export function EmailList({ rows, back }: { rows: EmailRow[]; back: string }) {
  if (!rows.length) return <p className="text-sm text-muted">No emails yet.</p>;
  return (
    <ul className="space-y-2 text-sm" data-testid="email-log">{rows.map((r) => (
      <li key={r.id} className="rounded-lg border border-sand-200 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{r.subject}</span><EmailStatus status={r.status} /></div>
        <p className="mt-1 text-xs text-muted">To {r.audience === "owner" ? "you" : "guest"} ({r.to_address ?? "no address"}) · {new Date(r.created_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles" })}</p>
        {r.error && r.status !== "sent" && <p className="mt-1 text-xs text-red-800">{r.error}</p>}
        {r.status !== "sent" && <form action={resendEmailAction} className="mt-2"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={back} /><button className="text-xs font-semibold underline">Try sending again</button></form>}
      </li>))}
    </ul>
  );
}
