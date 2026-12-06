import Link from "next/link";
import { Breadcrumbs, JsonLd, PageHero } from "@/components/ui";
import { breadcrumbJsonLd, pageMeta } from "@/lib/seo";
import { getSettings } from "@/lib/settings";
import { bpsToPct } from "@/lib/money";

export const generateMetadata = () => pageMeta({ title: "How Direct RV Booking Works", description: "How to rent a motorhome directly from FreedomOnWheels Rentals: check availability, request your dates, get approved, pay securely and sign your agreement online.", path: "/how-it-works" });

export default async function HowItWorks() {
  const s = await getSettings();
  const steps = [
    ["Choose your RV and dates", "Each RV page shows live availability and an instant, itemized quote — nightly rates, fees, taxes, deposit and mileage — before you commit to anything."],
    ["Send a reservation request", `Enter your name, email and phone and send your request (no password needed; we email you a link to your trip). Your dates are held for up to ${s.booking.holdHours} hours while we review it personally.`],
    ["We approve your trip", `Once approved, you'll receive a secure payment link. Pay the reservation payment${s.pricing.reservationPaymentBps < 10000 ? ` (${bpsToPct(s.pricing.reservationPaymentBps)} of the total)` : ""} within ${s.booking.paymentWindowHours} hours to confirm your dates.`],
    ["Complete your trip details online", `Sign the rental agreement electronically${s.booking.requireDriversLicense ? ", upload your driver's license" : ""}${s.booking.requireInsuranceProof ? " and proof of insurance" : ""}, and pay the remaining balance ${s.pricing.balanceDueDaysBefore} days before pickup.`],
    ["Pickup & walkthrough", "We meet you in San Marcos for a full walkthrough of the motorhome's systems. Your refundable security deposit is placed shortly before pickup."],
    ["Return & deposit release", "Return the RV, we do a quick inspection together and release your deposit — less any agreed charges such as extra miles."],
  ];
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "How it works", path: "/how-it-works" }])} />
      <JsonLd data={{ "@context": "https://schema.org", "@type": "HowTo", name: "How to rent an RV directly from FreedomOnWheels Rentals", step: steps.map(([name, text], i) => ({ "@type": "HowToStep", position: i + 1, name, text })) }} />
      <PageHero eyebrow="Direct booking" title="How booking works" intro="A simple, transparent process — with a real person reviewing every reservation.">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "How it works" }]} />
      </PageHero>
      <section className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <ol className="relative space-y-8 border-l-2 border-sand-200 pl-8">
          {steps.map(([t, d], i) => (
            <li key={t} className="relative">
              <span className="absolute -left-[2.85rem] flex h-9 w-9 items-center justify-center rounded-full bg-forest-800 font-semibold text-white">{i + 1}</span>
              <h2 className="text-2xl font-semibold text-forest-900">{t}</h2>
              <p className="mt-2 text-lg leading-relaxed text-muted">{d}</p>
            </li>
          ))}
        </ol>
        <div className="mt-12 flex flex-wrap gap-3"><Link href="/rvs" className="btn btn-primary">Check availability</Link><Link href="/faq" className="btn btn-ghost">Read the FAQ</Link></div>
      </section>
    </>
  );
}
