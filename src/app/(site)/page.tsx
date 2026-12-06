import Link from "next/link";
import Image from "next/image";
import { HeroArt } from "@/components/brand";
import { VehicleCard } from "@/components/vehicle-card";
import { AvailabilitySearch } from "@/components/availability-search";
import { Icon } from "@/components/amenity-icon";
import { JsonLd } from "@/components/ui";
import { allInPrices, listActiveVehicles } from "@/lib/booking";
import { mediaUrl, publishedPosts, publishedTestimonials, vehiclePhotos } from "@/lib/content";
import { getSettings } from "@/lib/settings";
import { nextAvailable } from "@/lib/storefront";
import { addDays, todayLA } from "@/lib/dates";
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
  { name: "Big Bear", note: "Mountain lakes & pines" },
  { name: "SoCal beaches", note: "Coastal camping" },
  { name: "Zion & Grand Canyon", note: "Red-rock road trip" },
];

export default async function Home() {
  const [s, vehicles, guides, testimonials] = await Promise.all([getSettings(), listActiveVehicles(), publishedPosts("guide"), publishedTestimonials(3)]);
  const allIn = await allInPrices(vehicles);
  const photos = await vehiclePhotos(vehicles.map((v) => v.id));
  const available = await Promise.all(vehicles.map((v) => nextAvailable(v, s.pricing.minLeadDays)));
  const guideSlugs = new Set(guides.map((g) => g.slug));
  const lead = vehicles[0];
  // Hero: the cover photo the owner chose (first photo, ideally an exterior). Illustration only until real photos exist.
  // AI-generated pictures are never used as the hero.
  const real = photos.filter((p) => !p.ai);
  const leadPhoto = lead ? real.find((p) => p.vehicle_id === lead.id && p.category === "exterior") ?? real.find((p) => p.vehicle_id === lead.id) : undefined;
  const today = todayLA();
  const checkHref = vehicles.length === 1 ? `/rvs/${lead.slug}#availability` : "/rvs";
  return (
    <>
      <JsonLd data={localBusinessJsonLd(s.business)} />
      {/* HERO + SEARCH */}
      <section className="relative isolate overflow-hidden bg-forest-950">
        {leadPhoto
          ? <Image src={mediaUrl(leadPhoto.storage_key)} alt={leadPhoto.alt} fill priority fetchPriority="high" sizes="100vw" className="-z-10 object-cover" />
          : <HeroArt className="absolute inset-0 -z-10 h-full w-full" />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-forest-950/85 via-forest-950/35 to-forest-950/25 sm:bg-gradient-to-r sm:from-forest-950/85 sm:via-forest-950/40 sm:to-transparent" />
        <div className="mx-auto flex min-h-[34rem] max-w-7xl flex-col justify-end px-4 pb-8 pt-24 sm:min-h-[38rem] sm:px-6 sm:pb-12 lg:min-h-[40rem]">
          <p className="animate-rise text-xs font-semibold uppercase tracking-[0.26em] text-gold-400">Owner-operated · {s.business.locality}, California</p>
          <h1 className="animate-rise mt-3 max-w-2xl text-[2.4rem] leading-[1.05] text-white [animation-delay:80ms] sm:text-6xl">Luxury motorhome rentals, direct from the owner.</h1>
          <p className="animate-rise mt-4 max-w-lg text-base text-sand-100/90 [animation-delay:140ms] sm:text-lg">Pick up in North County San Diego. Live availability, an itemized quote, and the owner on hand for your handover.</p>
          <div className="animate-rise mt-7 max-w-4xl [animation-delay:200ms]">
            <AvailabilitySearch vehicles={vehicles.map((v) => ({ slug: v.slug, name: `${v.year ?? ""} ${v.name}`.trim() }))} today={today} minNights={lead?.min_nights ?? 1} earliest={addDays(today, s.pricing.minLeadDays)} />
          </div>
        </div>
      </section>

      {/* TRUST STRIP */}
      <div className="border-b border-line bg-white">
        <ul className="no-scrollbar mx-auto flex max-w-7xl gap-8 overflow-x-auto px-4 py-4 text-sm text-forest-800 sm:justify-between sm:px-6">
          {[["check", "Book direct, no marketplace fees"], ["satellite", "Starlink & solar for off-grid trips"], ["pin", `Pickup in ${s.business.locality}`], ["people", "Owner approves & hands over every trip"]].map(([i, t]) => (
            <li key={t} className="flex shrink-0 items-center gap-2"><Icon name={i as "check"} className="h-4 w-4 text-sunset-600" />{t}</li>
          ))}
        </ul>
      </div>

      {/* FLEET */}
      <section className="section" aria-labelledby="fleet-h">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="eyebrow">The fleet</p><h2 id="fleet-h" className="mt-2 text-3xl text-forest-950 sm:text-4xl">{vehicles.length > 1 ? "Choose your motorhome" : "Your motorhome"}</h2></div>
          {vehicles.length > 1 && <Link href="/rvs" className="text-sm font-semibold text-forest-800 underline-offset-4 hover:underline">All RVs →</Link>}
        </div>
        <div className={`mt-8 grid gap-6 ${vehicles.length > 1 ? "lg:grid-cols-2" : ""}`}>
          {vehicles.map((v, i) => <VehicleCard key={v.id} v={v} allIn={allIn.get(v.id)} wide={vehicles.length === 1} photo={photos.find((p) => p.vehicle_id === v.id)} priority={i === 0 && !leadPhoto} showPrice={s.site.pricingConfirmed} available={available[i]} />)}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="bg-forest-950 text-sand-100" aria-labelledby="how-h">
        <div className="section grid gap-10 lg:grid-cols-[0.9fr_2fr] lg:items-start">
          <div><p className="eyebrow !text-gold-400">How it works</p><h2 id="how-h" className="mt-2 text-3xl text-white sm:text-4xl">Simple, transparent, personal.</h2>
            <Link href="/how-it-works" className="mt-5 inline-block text-sm font-semibold text-gold-400 underline-offset-4 hover:underline">Booking details →</Link></div>
          <ol className="grid gap-6 sm:grid-cols-3">
            {[
              ["Choose dates", "See live availability and an itemized quote: every night, fee and the refundable deposit."],
              ["Request", "Nothing is charged to ask. Your dates are held while the owner reviews your request."],
              ["Pay & go", "Once approved, pay securely online, sign the agreement and meet the owner at pickup."],
            ].map(([t, d], i) => (
              <li key={t} className="border-t border-white/15 pt-5">
                <span className="font-display text-sm text-gold-400" aria-hidden="true">0{i + 1}</span>
                <h3 className="mt-2 text-xl text-white">{t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-sand-200">{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* DESTINATIONS */}
      <section className="section" aria-labelledby="dest-h">
        <p className="eyebrow">Where to go</p>
        <h2 id="dest-h" className="mt-2 text-3xl text-forest-950 sm:text-4xl">Road trips from San Diego</h2>
        <ul className="no-scrollbar -mx-4 mt-8 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0">
          {DESTINATIONS.map((d) => {
            const inner = (<><span className="font-display text-xl text-forest-950">{d.name}</span><span className="mt-1 block text-sm text-muted">{d.note}</span>{d.slug && guideSlugs.has(d.slug) && <span className="mt-4 block text-sm font-semibold text-sunset-700">Read the guide →</span>}</>);
            return (
              <li key={d.name} className="min-w-[70%] snap-start rounded-2xl border border-line bg-gradient-to-br from-sand-50 to-white p-6 sm:min-w-0">
                {d.slug && guideSlugs.has(d.slug) ? <Link href={`/guides/${d.slug}`} className="block">{inner}</Link> : inner}
              </li>
            );
          })}
        </ul>
      </section>

      {/* TESTIMONIALS: only real, permission-confirmed reviews */}
      {testimonials.length > 0 && (
        <section className="section pt-0" aria-labelledby="rev-h">
          <h2 id="rev-h" className="text-3xl text-forest-950 sm:text-4xl">What guests say</h2>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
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
      <section className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-sand-100 px-6 py-10 sm:flex-row sm:items-center sm:px-12">
          <div><h2 className="text-2xl text-forest-950 sm:text-3xl">Ready when you are.</h2><p className="mt-2 text-muted">Live availability. No account needed to look.</p></div>
          <Link href={checkHref} className="btn btn-primary">Check your dates</Link>
        </div>
      </section>
    </>
  );
}
