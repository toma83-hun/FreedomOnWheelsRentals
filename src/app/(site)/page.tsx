import Link from "next/link";
import Image from "next/image";
import { HeroArt } from "@/components/brand";
import { VehicleCard } from "@/components/vehicle-card";
import { JsonLd } from "@/components/ui";
import { listActiveVehicles } from "@/lib/booking";
import { getBlocks, mediaUrl, publishedPosts, publishedTestimonials, vehiclePhotos } from "@/lib/content";
import { getSettings } from "@/lib/settings";
import { localBusinessJsonLd, pageMeta } from "@/lib/seo";


export async function generateMetadata() {
  return pageMeta({
    title: "Luxury RV & Motorhome Rentals in San Diego County | FreedomOnWheels Rentals",
    description: "Rent a Class A motorhome direct from the owner in San Marcos, CA. Starlink internet, solar power and transparent pricing. Serving San Diego, Carlsbad, Oceanside, Escondido and Southern California.",
    path: "/",
  });
}

const DESTINATIONS = [
  { name: "Joshua Tree", note: "Desert stargazing", slug: "joshua-tree-rv-trip-from-san-diego" },
  { name: "Southern California beaches", note: "Coastal camping" },
  { name: "Big Bear", note: "Mountain lakes & pines" },
  { name: "Yosemite", note: "Granite giants" },
  { name: "Grand Canyon", note: "Classic road trip" },
  { name: "Zion", note: "Red-rock canyons" },
];

export default async function Home() {
  const [s, vehicles, blocks, guides, testimonials] = await Promise.all([getSettings(), listActiveVehicles(), getBlocks("home."), publishedPosts("guide"), publishedTestimonials(3)]);
  const photos = await vehiclePhotos(vehicles.map((v) => v.id));
  const guideSlugs = new Set(guides.map((g) => g.slug));
  const lead = vehicles[0];
  const leadPhoto = lead ? photos.find((p) => p.vehicle_id === lead.id) : undefined;
  const leadTitle = lead ? `${lead.year ?? ""} ${lead.name}`.trim() : null;
  const checkHref = vehicles.length === 1 ? `/rvs/${lead.slug}#availability` : "/rvs";
  return (
    <>
      <JsonLd data={localBusinessJsonLd(s.business)} />
      {/* HERO */}
      <section className="relative isolate overflow-hidden bg-forest-950">
        {leadPhoto
          ? <Image src={mediaUrl(leadPhoto.storage_key)} alt={leadPhoto.alt} fill priority fetchPriority="high" sizes="100vw" className="-z-10 object-cover" />
          : <HeroArt className="absolute inset-0 -z-10 h-full w-full" />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-forest-950/90 via-forest-950/55 to-forest-950/10" />
        <div className="mx-auto flex min-h-[70svh] max-w-7xl flex-col justify-center px-4 py-14 sm:px-6 sm:py-20">
          <p className="animate-rise text-xs font-semibold uppercase tracking-[0.28em] text-gold-400">{lead?.vehicle_class ?? "Motorhome rental"} · Pickup in {s.business.locality}, California</p>
          <h1 className="animate-rise mt-4 max-w-3xl text-4xl font-semibold leading-[1.06] text-white [animation-delay:80ms] sm:text-6xl lg:text-7xl">{leadTitle ? <>Rent our {leadTitle}</> : (blocks["home.hero.title"] ?? s.business.slogan)}</h1>
          <p className="animate-rise mt-5 max-w-xl text-lg leading-relaxed text-sand-100/90 [animation-delay:160ms]">{lead ? `Book directly with the owner.${lead.sleeps ? ` Sleeps ${lead.sleeps}.` : ""} Pick up in ${s.business.locality}, North County San Diego, and head anywhere in Southern California and beyond.` : blocks["home.hero.subtitle"]}</p>
          <div className="animate-rise mt-8 flex flex-wrap gap-3 [animation-delay:240ms]">
            <Link href={checkHref} className="btn btn-primary text-base">Check availability</Link>
            <Link href="/how-it-works" className="btn border border-white/40 text-white hover:bg-white/10">How booking works</Link>
          </div>
          <ul className="animate-rise mt-10 grid max-w-2xl grid-cols-2 gap-3 text-sm text-sand-100 [animation-delay:320ms] sm:grid-cols-4">
            {["Direct from the owner", "Itemized pricing", "Owner approves every trip", "Personal handover"].map((t) => (
              <li key={t} className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-gold-400" />{t}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* FLEET */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6" aria-labelledby="fleet-h">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sunset-700">The fleet</p>
            <h2 id="fleet-h" className="mt-2 text-4xl font-semibold text-forest-900">{vehicles.length > 1 ? "Motorhomes we own, maintain and love" : "The motorhome we own, maintain and love"}</h2>
          </div>
          {vehicles.length > 1 && <Link href="/rvs" className="text-sm font-semibold text-forest-800 underline-offset-4 hover:underline">View all RVs →</Link>}
        </div>
        <div className={`mt-10 grid gap-8 ${vehicles.length > 1 ? "md:grid-cols-2" : "max-w-3xl"}`}>
          {vehicles.map((v, i) => <VehicleCard key={v.id} v={v} photo={photos.find((p) => p.vehicle_id === v.id)} priority={i === 0} showPrice={s.site.pricingConfirmed} />)}
        </div>
      </section>

      {/* WHY DIRECT */}
      <section className="bg-forest-900 text-sand-100" aria-labelledby="why-h">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-gold-400">Why book direct</p>
            <h2 id="why-h" className="mt-2 text-4xl font-semibold text-white">{blocks["home.why.title"] ?? "Book direct. Travel better."}</h2>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-sand-200">You deal with the people who own and maintain your motorhome — from your first question to the moment you hand back the keys.</p>
          </div>
          <dl className="grid gap-6 sm:grid-cols-2">
            {[
              ["No marketplace fees", "Book on our own website and there's no third-party service fee added to your total."],
              ["Every fee up front", "See an itemized quote — nightly rates, fees, taxes and deposit — before you request."],
              ["One point of contact", "Talk directly with the owner about your route, campgrounds and questions."],
              ["Equipped for off-grid", "Starlink, solar and serious battery power for remote campsites."],
            ].map(([t, d]) => (
              <div key={t} className="rounded-2xl border border-white/10 bg-white/[0.04] p-6">
                <dt className="font-display text-xl font-semibold text-white">{t}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-sand-200">{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6" aria-labelledby="how-h">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sunset-700">Simple & transparent</p>
        <h2 id="how-h" className="mt-2 text-4xl font-semibold text-forest-900">Three steps to the open road</h2>
        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {[
            ["Pick your dates", "Check live availability and see your full itemized quote instantly."],
            ["Request & get approved", "Send a request — your dates are held while we personally review it."],
            ["Pay securely & go", "Once approved, pay online with a secure payment link, sign your agreement and hit the road."],
          ].map(([t, d], i) => (
            <li key={t} className="card p-7">
              <span className="font-display text-5xl font-semibold text-sunset-700" aria-hidden="true">0{i + 1}</span>
              <h3 className="mt-4 text-xl font-semibold text-forest-900">{t}</h3>
              <p className="mt-2 text-muted">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* DESTINATIONS */}
      <section className="bg-sand-100" aria-labelledby="dest-h">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-sunset-700">Where to go</p>
          <h2 id="dest-h" className="mt-2 text-4xl font-semibold text-forest-900">Road trips from San Diego</h2>
          <ul className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-3">
            {DESTINATIONS.map((d) => {
              const inner = (<><span className="font-display text-xl font-semibold text-forest-900 sm:text-2xl">{d.name}</span><span className="mt-1 block text-sm text-muted">{d.note}</span></>);
              return (
                <li key={d.name} className="rounded-2xl border border-sand-300/60 bg-gradient-to-br from-white to-sand-50 p-6">
                  {d.slug && guideSlugs.has(d.slug) ? <Link href={`/guides/${d.slug}`} className="block">{inner}<span className="mt-3 block text-sm font-semibold text-sunset-700">Read the guide →</span></Link> : inner}
                </li>
              );
            })}
          </ul>
          {guides.length > 0 && <p className="mt-6 text-sm text-muted"><Link className="underline" href="/guides">Browse travel guides</Link></p>}
        </div>
      </section>

      {/* TESTIMONIALS — only real, permission-confirmed reviews */}
      {testimonials.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6" aria-labelledby="rev-h">
          <h2 id="rev-h" className="text-4xl font-semibold text-forest-900">What guests say</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {testimonials.map((t) => (
              <figure key={t.id} className="card p-7">
                {t.rating && <p className="text-gold-400" aria-label={`${t.rating} out of 5 stars`}>{"★".repeat(t.rating)}</p>}
                <blockquote className="mt-3 text-forest-900">“{t.body}”</blockquote>
                <figcaption className="mt-4 text-sm text-muted">{t.author_name}{t.location ? `, ${t.location}` : ""} · <span className="text-xs">{t.source}</span></figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6">
        <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-sunset-500 to-sunset-600 px-8 py-14 text-white sm:px-14">
          <h2 className="max-w-2xl text-4xl font-semibold">Ready when you are.</h2>
          <p className="mt-3 max-w-xl text-lg text-white/90">Check live availability for your dates. No account needed to look.</p>
          <Link href={checkHref} className="btn mt-8 bg-white text-sunset-700 hover:bg-sand-50">Check availability</Link>
        </div>
      </section>
    </>
  );
}
