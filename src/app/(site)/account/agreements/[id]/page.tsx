import { fmtDateTime } from "@/lib/dates";
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { renderMarkdown } from "@/lib/markdown";
import type { Agreement } from "@/lib/agreements";
import { SignForm } from "./sign-form";

export const metadata = { title: "Rental agreement", robots: { index: false } };

export default async function AgreementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/account/agreements/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const a = await one<Agreement & { customer_id: string }>("SELECT a.*, b.customer_id FROM agreements a JOIN bookings b ON b.id=a.booking_id WHERE a.id=$1", [id]);
  if (!a || a.customer_id !== user.id) notFound();
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link href={`/account/bookings/${a.booking_id}`} className="text-sm text-forest-800 underline">← Back to booking</Link>
      <h1 className="mt-4 text-3xl font-semibold text-forest-900">Rental agreement</h1>
      <div className="card prose-fow mt-6 max-h-[60vh] overflow-y-auto p-6 text-[0.95rem]" tabIndex={0} aria-label="Agreement text" dangerouslySetInnerHTML={{ __html: renderMarkdown(a.rendered_body) }} />
      {a.status === "signed" ? (
        <div className="card mt-6 p-6"><p className="font-semibold text-emerald-800">Signed by {a.signer_name} on {fmtDateTime(a.signed_at!)}</p><a className="btn btn-dark mt-4" href={`/api/agreements/${a.id}/pdf`}>Download PDF</a></div>
      ) : (
        <SignForm agreementId={a.id} hash={a.body_sha256} defaultName={user.name} />
      )}
    </div>
  );
}
