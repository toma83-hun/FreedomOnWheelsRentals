import Link from "next/link";
import { requireAdmin, adminMfaRequired } from "@/lib/auth";
import { q } from "@/lib/db";
import { getSettings, siteMode } from "@/lib/settings";
import { paymentsMode } from "@/lib/payments";
import { bookingBlockers } from "@/lib/booking";
import { PushToggle } from "@/app/(site)/account/client";
import { AdminPage, Check, Field, Panel, Submit } from "../_ui";
import { saveBusiness, saveBooking, testNotification } from "./actions";

export const metadata = { title: "Settings" };

export default async function Settings({ searchParams }: { searchParams: Promise<{ msg?: string; err?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const s = await getSettings();
  const outbox = await q<{ channel: string; subject: string; status: string; error: string | null; to_address: string | null; created_at: string }>("SELECT channel, subject, status, error, to_address, created_at FROM notifications WHERE audience='owner' AND channel <> 'in_app' ORDER BY created_at DESC LIMIT 15");
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  const status: [string, boolean, string][] = [
    ["Site mode", siteMode() === "live", siteMode() === "live" ? "Live (indexable)" : "Private preview (hidden from search engines)"],
    ["Payments", paymentsMode() === "stripe", paymentsMode() === "stripe" ? (key.startsWith("sk_live") ? "Stripe LIVE" : "Stripe test mode") : "Simulated (no Stripe keys yet)"],
    ["Stripe webhook", !!process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_WEBHOOK_SECRET ? "Configured" : "Not configured"],
    ["Email delivery", !!process.env.SMTP_HOST, process.env.SMTP_HOST ? `SMTP via ${process.env.SMTP_HOST}` : "Not configured — emails are kept in the outbox only"],
    ["Push notifications", !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ? "Enabled" : "VAPID keys missing"],
    ["Owner two-step verification", admin.totp_enabled, admin.totp_enabled ? "On" : adminMfaRequired() ? "Required — not set" : "Off (required in production)"],
    ["Scheduled jobs", !!process.env.CRON_SECRET, process.env.CRON_SECRET ? "Secret set — schedule /api/cron/* (see DEPLOYMENT.md)" : "CRON_SECRET missing"],
  ];
  const b = s.business, bk = s.booking;
  // Site-wide reasons the live site would refuse online requests (per-RV "details verified" is checked on each RV).
  const closedBecause = await bookingBlockers({ data_verified: true });
  return (
    <AdminPage title="Settings" sp={sp}>
      <div className="space-y-6">
        <Panel title="System status">
          <ul className="divide-y divide-sand-100 text-sm">{status.map(([l, ok, d]) => <li key={l} className="flex items-center justify-between gap-3 py-2"><span>{l}</span><span className={`text-right ${ok ? "text-emerald-700" : "text-amber-700"}`}>{ok ? "✓ " : "• "}{d}</span></li>)}</ul>
          {!admin.totp_enabled && <Link href="/mfa/setup" className="btn btn-dark mt-3">Set up two-step verification</Link>}
        </Panel>
        <Panel title="Notifications on this device">
          <PushToggle vapid={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""} />
          <form action={testNotification} className="mt-3"><Submit small tone="ghost">Send test notification</Submit></form>
          <details className="mt-3"><summary className="cursor-pointer text-sm font-medium">Owner notification outbox</summary>
            <ul className="mt-2 space-y-1 text-xs">{outbox.map((o, i) => <li key={i} className="flex justify-between gap-2"><span>{o.subject}</span><span className="text-muted">{o.channel} · {o.status}{o.error ? ` (${o.error.slice(0, 60)})` : ""}</span></li>)}</ul></details>
        </Panel>
        <Panel title="Online booking on the live site">
          <p className={`text-sm font-semibold ${closedBecause.length ? "text-amber-800" : "text-emerald-700"}`} data-testid="booking-status">{closedBecause.length ? "Closed: guests see “Request a quote” and send an inquiry instead" : "Open: guests can send booking requests (you still approve each one unless instant approval is on)"}</p>
          {closedBecause.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm text-muted">{closedBecause.map((x) => <li key={x}>{x}</li>)}</ul>}
          <p className="mt-2 text-xs text-muted">Turn online booking on or off with the first switch under “Booking rules” below. Each RV must also be marked as verified in Fleet. The private preview always accepts test requests.</p>
        </Panel>
        <Panel title="Business details">
          <form action={saveBusiness} className="grid gap-4 sm:grid-cols-2">
            <Field label="Brand name" name="name" defaultValue={b.name} /><Field label="Legal name" name="legalName" defaultValue={b.legalName} />
            <Field label="Slogan" name="slogan" defaultValue={b.slogan} /><Field label="Phone" name="phone" defaultValue={b.phone} type="tel" />
            <Field label="Public email" name="email" defaultValue={b.email} type="email" /><Field label="Hours" name="hours" defaultValue={b.hours} placeholder="By appointment, 7 days" />
            <Field label="Street address" name="streetAddress" defaultValue={b.streetAddress} hint="Leave blank to keep your address private (service-area business)" />
            <Field label="City" name="locality" defaultValue={b.locality} /><Field label="State" name="region" defaultValue={b.region} /><Field label="ZIP" name="postalCode" defaultValue={b.postalCode} />
            <div className="sm:col-span-2"><Field label="Service area (comma-separated)" name="serviceArea" defaultValue={b.serviceArea.join(", ")} /></div>
            <div className="sm:col-span-2"><Field label="Pickup location note" name="pickupLocationNote" defaultValue={b.pickupLocationNote} /></div>
            <Field label="Facebook URL" name="facebook" defaultValue={b.social.facebook} /><Field label="Instagram URL" name="instagram" defaultValue={b.social.instagram} />
            <Field label="YouTube URL" name="youtube" defaultValue={b.social.youtube} /><Field label="TikTok URL" name="tiktok" defaultValue={b.social.tiktok} />
            <Field label="Latitude (optional)" name="latitude" defaultValue={b.latitude ?? ""} /><Field label="Longitude (optional)" name="longitude" defaultValue={b.longitude ?? ""} />
            <div><Submit>Save business details</Submit></div>
          </form>
        </Panel>
        <Panel title="Booking rules, deposits & policies">
          <form action={saveBooking} className="grid gap-4 sm:grid-cols-2">
            <Field label="Hold requested dates for (hours)" name="holdHours" type="number" defaultValue={bk.holdHours} />
            <Field label="Time to pay after approval (hours)" name="paymentWindowHours" type="number" defaultValue={bk.paymentWindowHours} />
            <div className="sm:col-span-2"><Check name="directBookingEnabled" label="Accept online booking requests" defaultChecked={bk.directBookingEnabled} hint="Off = the website takes inquiries only. Live payments additionally need your separate go-ahead." /></div>
            <div className="sm:col-span-2"><Check name="autoConfirm" label="Instant approval (skip owner review)" defaultChecked={bk.autoConfirm} hint="Off = you approve every request (recommended at launch)" /></div>
            <Field label="Minimum driver age" name="minDriverAge" type="number" defaultValue={bk.minDriverAge ?? ""} hint="Leave empty until decided — nothing is shown to customers until you set it." />
            <Field label="Pickup window" name="pickupWindow" defaultValue={bk.pickupWindow} placeholder="e.g. 2–5 pm" /><Field label="Return window" name="returnWindow" defaultValue={bk.returnWindow} placeholder="e.g. by 11 am" />
            <div className="sm:col-span-2"><Check name="requireDriversLicense" label="Require driver's license upload" defaultChecked={bk.requireDriversLicense} />
              <Check name="requireInsuranceProof" label="Require proof of insurance upload" defaultChecked={bk.requireInsuranceProof} /></div>
            <div className="sm:col-span-2"><Field label="Insurance requirements shown to guests & inserted into the agreement" name="insuranceRequirementText" textarea rows={3} defaultValue={bk.insuranceRequirementText} hint="Write this once your commercial rental insurance is arranged." /></div>
            <div><label className="label">Security deposit method</label><select className="input" name="depositMethod" defaultValue={s.payment.depositMethod}><option value="authorization">Card hold (authorization)</option><option value="charge_and_refund">Charge, refund after return</option><option value="manual">Collect manually</option></select>
              <p className="mt-1 text-xs text-muted">Card holds typically expire after ~7 days (Stripe online card payments), so they're placed shortly before pickup and can lapse on long trips. "Charge and refund" works for any length but refunds take 5–10 days to reach the guest.</p></div>
            <Field label="Collect deposit (days before pickup)" name="depositCollectDaysBefore" type="number" defaultValue={s.payment.depositCollectDaysBefore} hint="0 = at pickup" />
            <Field label="Return deposit within (hours after drop-off)" name="depositReleaseHours" type="number" defaultValue={s.payment.depositReleaseHours} hint="Fees owed are deducted first" />
            <Field label="Cancellation refund tiers" name="tiers" textarea rows={4} defaultValue={bk.cancellationTiers.map((t) => `${t.daysBefore}: ${t.refundBps / 100}%`).join("\n")} hint="'30: 100%' = cancelled 30+ days before pickup gets 100% of rental payments back" />
            <Field label="Cancellation policy text (optional — overrides the tier summary)" name="cancellationPolicyText" textarea rows={4} defaultValue={bk.cancellationPolicyText} />
            <div className="sm:col-span-2"><Field label="Fuel & propane return rule" name="fuelPolicyText" textarea rows={2} defaultValue={bk.fuelPolicyText} hint="Shown on each RV page once you approve the policies." /></div>
            <Field label="Site announcement bar" name="announcement" defaultValue={s.site.announcement} placeholder="e.g. Now booking summer 2027!" />
            <div className="sm:col-span-2"><Check name="generatorClaimConfirmed" label="Show generator allowance in quotes (confirm generator policy first)" defaultChecked={s.site.generatorClaimConfirmed} />
              <Check name="policiesApproved" label="I approve these booking, deposit and cancellation policies" defaultChecked={bk.policiesApproved} /></div>
            <div><Submit>Save booking settings</Submit></div>
          </form>
        </Panel>
        <p className="text-sm"><Link className="underline" href="/admin/audit">View audit log</Link></p>
      </div>
    </AdminPage>
  );
}
