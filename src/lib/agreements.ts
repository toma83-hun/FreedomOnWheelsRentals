import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { one, q, tx } from "./db";
import { sha256 } from "./crypto";
import { renderTemplate, stripMarkdown } from "./markdown";
import { getSettings } from "./settings";
import { prettyDate } from "./dates";
import { usd, bpsToPct } from "./money";
import type { Booking } from "./booking";
import { audit } from "./audit";

export type Template = { id: string; name: string; version: number; body: string; status: "draft" | "approved" | "retired"; change_note: string | null; created_at: string; approved_at: string | null };
export type Agreement = {
  id: string; booking_id: string; template_id: string; rendered_body: string; body_sha256: string; status: "pending" | "signed" | "void";
  signer_name: string | null; signer_email: string | null; signature_image: string | null; signed_at: string | null; signer_ip: string | null;
  signer_user_agent: string | null; esign_consent: boolean; created_at: string;
};

export const TEMPLATE_VARIABLES = [
  "business_name", "business_legal_name", "customer_name", "customer_email", "customer_phone", "booking_ref", "vehicle_name",
  "vehicle_description", "pickup_date", "return_date", "pickup_time", "return_time", "nights", "rental_total", "price_breakdown",
  "security_deposit", "mileage_allowance", "extra_mile_rate", "generator_allowance", "extra_generator_rate", "cancellation_policy",
  "insurance_requirement", "min_driver_age", "agreement_date",
] as const;

export async function currentTemplate(): Promise<Template | null> {
  return (await one<Template>("SELECT * FROM agreement_templates WHERE status='approved' ORDER BY version DESC LIMIT 1"))
    ?? one<Template>("SELECT * FROM agreement_templates WHERE status='draft' ORDER BY version DESC LIMIT 1");
}

export async function agreementVariables(bookingId: string): Promise<Record<string, string>> {
  const s = await getSettings();
  const b = await one<Booking & { customer_name: string | null; customer_email: string | null; customer_phone: string | null; vname: string; year: number | null; make: string | null; model: string | null; included_miles_per_night: number | null; extra_mile_cents: number; generator_hours_per_night: number | null; extra_generator_hour_cents: number }>(
    `SELECT b.*, u.name customer_name, u.email customer_email, u.phone customer_phone, v.name vname, v.year, v.make, v.model,
            v.included_miles_per_night, v.extra_mile_cents, v.generator_hours_per_night, v.extra_generator_hour_cents
       FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id LEFT JOIN users u ON u.id=b.customer_id WHERE b.id=$1`, [bookingId]);
  if (!b) throw new Error("booking not found");
  const nights = Math.round((Date.parse(b.end_date) - Date.parse(b.start_date)) / 86400000);
  const lines = (b.quote?.lines ?? []) as { label: string; detail?: string; amountCents: number }[];
  return {
    business_name: s.business.name,
    business_legal_name: s.business.legalName,
    customer_name: b.customer_name ?? "",
    customer_email: b.customer_email ?? "",
    customer_phone: b.customer_phone ?? "",
    booking_ref: b.ref,
    vehicle_name: b.vname,
    vehicle_description: [b.year, b.make, b.model].filter(Boolean).join(" "),
    pickup_date: prettyDate(b.start_date),
    return_date: prettyDate(b.end_date),
    pickup_time: b.pickup_time ?? s.booking.pickupWindow ?? "",
    return_time: b.return_time ?? s.booking.returnWindow ?? "",
    nights: String(nights),
    rental_total: usd(b.total_cents, { cents: true }),
    price_breakdown: lines.map((l) => `- ${l.label}${l.detail ? ` (${l.detail})` : ""}: ${usd(l.amountCents, { cents: true })}`).join("\n"),
    security_deposit: usd(b.deposit_cents, { cents: true }),
    mileage_allowance: b.included_miles_per_night == null ? "Unlimited" : `${b.included_miles_per_night * nights} miles (${b.included_miles_per_night} per night)`,
    extra_mile_rate: usd(b.extra_mile_cents, { cents: true }),
    generator_allowance: b.generator_hours_per_night == null ? "Unlimited" : `${b.generator_hours_per_night * nights} hours`,
    extra_generator_rate: usd(b.extra_generator_hour_cents, { cents: true }),
    cancellation_policy: s.booking.cancellationPolicyText || s.booking.cancellationTiers.map((t) => `- Cancelled ${t.daysBefore}+ days before pickup: ${bpsToPct(t.refundBps)} refund of rental payments`).join("\n"),
    insurance_requirement: s.booking.insuranceRequirementText || "[Insurance requirements to be specified by the owner]",
    min_driver_age: s.booking.minDriverAge != null ? String(s.booking.minDriverAge) : "[minimum age to be set by owner]",
    agreement_date: prettyDate(new Date().toISOString().slice(0, 10)),
  };
}

/** Create (or return the open) agreement for a booking, snapshotting the rendered text. */
export async function ensureAgreement(bookingId: string): Promise<Agreement> {
  const existing = await one<Agreement>("SELECT * FROM agreements WHERE booking_id=$1 AND status IN ('pending','signed')", [bookingId]);
  if (existing) return existing;
  const t = await currentTemplate();
  if (!t) throw new Error("No rental agreement template exists yet.");
  const body = renderTemplate(t.body, await agreementVariables(bookingId));
  const rendered = t.status === "draft" ? `> DRAFT TEMPLATE — NOT YET APPROVED BY FREEDOMONWHEELS RENTALS. For testing only; not a binding agreement.\n\n${body}` : body;
  return (await one<Agreement>(
    `INSERT INTO agreements(booking_id, template_id, rendered_body, body_sha256, status) VALUES ($1,$2,$3,$4,'pending')
     ON CONFLICT DO NOTHING RETURNING *`, [bookingId, t.id, rendered, sha256(rendered)]))
    ?? (await one<Agreement>("SELECT * FROM agreements WHERE booking_id=$1 AND status IN ('pending','signed')", [bookingId]))!;
}

export async function signAgreement(id: string, userId: string, data: { name: string; signature: string; consent: boolean; ip: string; ua: string; bodyHash: string }) {
  if (!data.consent) throw new Error("Please agree to sign electronically.");
  if (data.name.trim().length < 3) throw new Error("Please type your full legal name.");
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.signature) || data.signature.length > 400_000) throw new Error("Please draw your signature.");
  await tx(async (c) => {
    const a = await one<Agreement & { customer_id: string; email: string; site_live: boolean }>(
      "SELECT a.*, b.customer_id, u.email FROM agreements a JOIN bookings b ON b.id=a.booking_id JOIN users u ON u.id=b.customer_id WHERE a.id=$1 FOR UPDATE OF a", [id], c);
    if (!a || a.customer_id !== userId) throw new Error("Agreement not found.");
    if (a.status !== "pending") throw new Error("This agreement has already been signed.");
    if (a.body_sha256 !== data.bodyHash) throw new Error("The agreement changed while you were reviewing it. Please reload and review again.");
    const t = await one<{ status: string }>("SELECT status FROM agreement_templates WHERE id=$1", [a.template_id], c);
    if (t?.status !== "approved" && process.env.SITE_MODE === "live") throw new Error("This agreement is not yet available for signature.");
    await q(
      `UPDATE agreements SET status='signed', signer_name=$2, signer_email=$3, signature_image=$4, signed_at=now(), signer_ip=$5, signer_user_agent=$6, esign_consent=true WHERE id=$1`,
      [id, data.name.trim(), a.email, data.signature, data.ip, data.ua.slice(0, 300)], c);
    await q("INSERT INTO booking_events(booking_id, type, message, actor_id) VALUES ($1,'agreement_signed',$2,$3)", [a.booking_id, `Signed by ${data.name.trim()}`, userId], c);
    await audit(userId, "agreement.sign", "agreement", id, { hash: a.body_sha256 }, data.ip, c);
  });
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(tryLine, size) > width && line) { out.push(line); line = word; } else line = tryLine;
    }
    out.push(line);
  }
  return out;
}
// Standard PDF fonts are WinAnsi; replace characters they cannot encode.
const ansi = (s: string) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[—–]/g, "-").replace(/…/g, "...").replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, "");

export async function agreementPdf(a: Agreement): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Rental Agreement ${a.id}`);
  pdf.setProducer("FreedomOnWheels Rentals");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const margin = 56, width = 612 - margin * 2;
  let page = pdf.addPage([612, 792]);
  let y = 792 - margin;
  const ensure = (h: number) => { if (y - h < margin) { page = pdf.addPage([612, 792]); y = 792 - margin; } };
  const draw = (text: string, f: PDFFont, size: number, color = rgb(0.12, 0.16, 0.14), gap = 4) => {
    for (const l of wrap(ansi(text), f, size, width)) { ensure(size + gap); page.drawText(l, { x: margin, y: y - size, size, font: f, color }); y -= size + gap; }
  };
  draw("FreedomOnWheels Rentals — RV Rental Agreement", bold, 16);
  y -= 8;
  for (const raw of a.rendered_body.split("\n")) {
    const line = raw.trimEnd();
    if (!line) { y -= 6; continue; }
    const h = line.match(/^(#{1,4})\s+(.*)/);
    if (h) { y -= 6; draw(stripMarkdown(h[2]), bold, h[1].length === 1 ? 13 : 11.5); continue; }
    if (line.startsWith(">")) { draw(stripMarkdown(line), bold, 10, rgb(0.7, 0.2, 0.1)); continue; }
    const bullet = line.match(/^\s*[-*]\s+(.*)/);
    draw((bullet ? "•  " : "") + stripMarkdown(bullet ? bullet[1] : line).replace(/^\s*/, ""), font, 10);
  }
  y -= 16;
  ensure(150);
  draw("Electronic signature record", bold, 11.5);
  if (a.status === "signed") {
    if (a.signature_image) {
      const png = await pdf.embedPng(Buffer.from(a.signature_image.split(",")[1], "base64"));
      const scale = Math.min(220 / png.width, 70 / png.height);
      ensure(png.height * scale + 8);
      page.drawImage(png, { x: margin, y: y - png.height * scale, width: png.width * scale, height: png.height * scale });
      y -= png.height * scale + 8;
    }
    draw(`Signed by: ${a.signer_name} <${a.signer_email}>`, font, 9.5);
    draw(`Signed at: ${new Date(a.signed_at!).toISOString()} (UTC)`, font, 9.5);
    draw(`IP address: ${a.signer_ip ?? "-"}  ·  Consent to electronic signature: yes`, font, 9.5);
  } else draw("Not yet signed.", font, 9.5);
  draw(`Document fingerprint (SHA-256): ${a.body_sha256}`, font, 8, rgb(0.4, 0.4, 0.4));
  return pdf.save();
}
