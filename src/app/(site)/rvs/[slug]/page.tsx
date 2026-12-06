import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { BookingWidget } from "@/components/booking-widget";
import { MarketplaceRatings, MarketplaceReviews } from "@/components/marketplace-rating";
import { Breadcrumbs, JsonLd } from "@/components/ui";
import { HeroArt } from "@/components/brand";
import { AiBadge } from "@/components/ai-badge";
import { AmenityIcon, Icon } from "@/components/amenity-icon";
import { allInPrices, getVehicleBySlug, liveBookingBlockers } from "@/lib/booking";
import { mediaUrl, vehiclePhotos } from "@/lib/content";
import { q } from "@/lib/db";
import { renderMarkdown } from "@/lib/markdown";
import { usd } from "@/lib/money";
import { breadcrumbJsonLd, pageMeta } from "@/lib/seo";
import { appUrl, getSettings } from "@/lib/settings";
import type { Extra } from "@/lib/pricing";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const v = await getVehicleBySlug(slug);
  if (!v || !v.is_active) return {};
  const photo = (await vehiclePhotos([v.id])).find((p) => !p.ai); // AI images are never used as the share preview
  return pageMeta({
    title: v.seo_title ?? `${v.year} ${v.name} Rental — San Diego`,
    description: v.seo_description ?? `${v.year} ${v.name} for rent in San Marcos, CA.`,
    path: `/rvs/${v.slug}`,
    image: photo ? mediaUrl(photo.storage_key) : undefined,
  });
}

export default async function VehiclePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ start?: string; end?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ymd = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);
  const initialStart = ymd(sp.start), initialEnd = initialStart && ymd(sp.end) && ymd(sp.end)! > initialStart ? ymd(sp.end) : undefined;
  const v = await getVehicleBySlug(slug);
  if (!v || !v.is_active) notFound();
  const [photos, settings, extras] = await Promise.all([
    vehiclePhotos([v.id]), getSettings(),
    q<Extra & { description: string | null }>("SELECT * FROM extras WHERE is_active AND (vehicle_id = $1 OR vehicle_id IS NULL) ORDER BY sort_order", [v.id]),
  ]);
  const blockers = await liveBookingBlockers(v);
  const allIn = settings.site.pricingConfirmed ? (await allInPrices([v])).get(v.id) ?? null : null;
  const exterior = photos.filter((p) => p.category === "exterior");
  const interior = photos.filter((p) => p.category !== "exterior");
  const hero = photos[0];
  const title = `${v.year ?? ""} ${v.name}`.trim();
  const url = `${appUrl()}/rvs/${v.slug}`;
  const ld = {
    "@context": "https://schema.org",
    "@type": "Vehicle",
    "@id": `${url}#vehicle`,
    name: title,
    url,
    brand: v.make ? { "@type": "Brand", name: v.make } : undefined,
    model: v.model ?? undefined,
    vehicleModelDate: v.year ? String(v.year) : undefined,
    bodyType: v.vehicle_class ?? undefined,
    vehicleSeatingCapacity: v.seatbelts ?? undefined,
    description: v.seo_description ?? v.tagline ?? undefined,
    image: photos.map((p) => `${appUrl()}${mediaUrl(p.storage_key)}`),
    additionalProperty: Object.entries(v.specs).map(([name, value]) => ({ "@type": "PropertyValue", name, value })),
    // Never publish a price in structured data until the owner has confirmed pricing (Admin → Settings).
    // The advertised price is the all-in total for the minimum stay (mandatory fees included, SB 478).
    offers: allIn ? {
      "@type": "Offer",
      availability: "https://schema.org/InStock",
      businessFunction: "http://purl.org/goodrelations/v1#LeaseOut",
      priceCurrency: "USD",
      priceSpecification: { "@type": "UnitPriceSpecification", price: (allIn.totalCents / 100).toFixed(2), priceCurrency: "USD", referenceQuantity: { "@type": "QuantitativeValue", value: allIn.nights, unitCode: "DAY" } },
      seller: { "@id": `${appUrl()}/#business` },
      areaServed: settings.business.serviceArea.join(", "),
    } : undefined,
  };
  return (
    <>
      <JsonLd data={ld} />
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Our RVs", path: "/rvs" }, { name: title, path: `/rvs/${v.slug}` }])} />
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "Our RVs", path: "/rvs" }, { name: title }]} />
      </div>
      {/* Gallery: only the owner's real photos. Until they are uploaded, a brand illustration (clearly not a photo) holds the space. */}
      {photos.length === 0 && (
        <section className="mx-auto mt-5 max-w-7xl px-4 sm:px-6" aria-hidden="true">
          <div className="h-40 overflow-hidden rounded-[1.5rem] sm:h-56"><HeroArt className="h-full w-full" /></div>
        </section>
      )}
      {photos.length > 0 && (
        <section className="mx-auto mt-5 max-w-7xl px-4 sm:px-6" aria-label="Photos">
          <div className="relative hidden gap-2 overflow-hidden rounded-[1.5rem] md:grid md:grid-cols-4 md:grid-rows-2">
            {photos.length > 5 && <a href="#gallery" className="absolute bottom-4 right-4 z-10 rounded-full bg-white px-4 py-2 text-sm font-semibold text-forest-900 shadow-lg hover:bg-sand-50">Show all {photos.length} photos</a>}
            <div className={`relative ${photos.length > 1 ? "md:col-span-2 md:row-span-2" : "md:col-span-4 md:row-span-2 aspect-[16/7]"} min-h-[22rem]`}>
              <Image src={mediaUrl(hero.storage_key)} alt={hero.alt} fill priority fetchPriority="high" sizes="(min-width:768px) 50vw, 100vw" className="object-cover" />{hero.ai && <AiBadge />}
            </div>
            {photos.slice(1, 5).map((p) => (
              <div key={p.id} className="relative aspect-[4/3]">
                <Image src={mediaUrl(p.storage_key)} alt={p.alt} fill sizes="25vw" className="object-cover" />{p.ai && <AiBadge />}
              </div>
            ))}
          </div>
          {/* Phone: swipeable strip, lead photo first and loaded with priority */}
          <ul className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-2 md:hidden" aria-label="Photo gallery, swipe for more">
            {photos.map((p, i) => (
              <li key={p.id} className="relative aspect-[4/3] w-[88%] shrink-0 snap-center overflow-hidden rounded-2xl">
                <Image src={mediaUrl(p.storage_key)} alt={p.alt} fill priority={i === 0} sizes="88vw" className="object-cover" />{p.ai && <AiBadge />}
                <span className="absolute bottom-2 right-2 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">{i + 1}/{photos.length}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_400px]">
        <article>
          <p className="eyebrow">{v.vehicle_class}</p>
          <h1 className="mt-2 text-3xl text-forest-950 sm:text-[2.6rem] sm:leading-tight">{title}</h1>
          {v.tagline && <p className="mt-2 text-lg text-muted">{v.tagline}</p>}
          <MarketplaceRatings ratings={v.marketplace_ratings} />
          <ul className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line text-sm sm:grid-cols-4">
            {([
              v.sleeps ? ["people", "Sleeps", String(v.sleeps)] : null,
              v.length_ft ? ["ruler", "Length", `${Number(v.length_ft)} ft`] : null,
              ["moon", "Minimum", `${v.min_nights} night${v.min_nights > 1 ? "s" : ""}`],
              ["pin", "Pickup", `${settings.business.locality}, CA`],
            ].filter(Boolean) as [string, string, string][]).map(([i, l, val]) => (
              <li key={l} className="flex items-center gap-3 bg-white px-4 py-3"><Icon name={i as "pin"} className="h-5 w-5 shrink-0 text-sunset-600" /><span><span className="block text-xs text-muted">{l}</span><span className="font-semibold text-forest-950">{val}</span></span></li>
            ))}
          </ul>
          {allIn && <p className="mt-4 text-forest-900" data-testid="all-in-price"><span className="text-muted">From </span><span className="font-display text-2xl">{usd(allIn.totalCents)}</span><span className="text-muted"> for {allIn.nights} night{allIn.nights > 1 ? "s" : ""}, all required fees included</span><span className="block text-sm text-muted">Pet fees, optional extras and extra miles are added only if they apply. The refundable security deposit is collected separately at pickup.</span></p>}
          <a href="#availability" className="btn btn-primary mt-6 w-full sm:w-auto lg:hidden">Check availability</a>

          <div className="prose-fow mt-8" dangerouslySetInnerHTML={{ __html: renderMarkdown(v.description) }} />

          {v.amenities.length > 0 && (
            <section className="mt-12" aria-labelledby="amen-h">
              <h2 id="amen-h" className="text-2xl text-forest-950">What this RV offers</h2>
              <ul className="mt-5 grid gap-x-6 gap-y-3.5 sm:grid-cols-2">
                {v.amenities.map((a) => (
                  <li key={a} className="flex items-center gap-3 text-forest-900">
                    <AmenityIcon text={a} className="h-5 w-5 shrink-0 text-sunset-600" />{a}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {v.included_equipment.length > 0 && (
            <section className="mt-12"><h2 className="text-2xl text-forest-950">Included equipment</h2>
              <ul className="mt-4 list-disc space-y-1 pl-6 text-forest-900">{v.included_equipment.map((x) => <li key={x}>{x}</li>)}</ul>
            </section>
          )}
          {Object.keys(v.specs).length > 0 && (
            <section className="mt-12" aria-labelledby="spec-h">
              <h2 id="spec-h" className="text-2xl text-forest-950">Specifications</h2>
              <dl className="mt-5 grid overflow-hidden rounded-2xl border border-sand-200 bg-white sm:grid-cols-2">
                {Object.entries(v.specs).map(([k, val]) => (
                  <div key={k} className="flex justify-between gap-4 border-b border-sand-100 px-5 py-3 text-sm">
                    <dt className="text-muted">{k}</dt><dd className="text-right font-medium text-forest-900">{val}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {(exterior.length > 0 || interior.length > 0) && (
            <section id="gallery" className="mt-12 scroll-mt-24" aria-labelledby="gal-h">
              <h2 id="gal-h" className="text-2xl text-forest-950">Photos</h2>
              {[["Exterior", exterior], ["Interior & amenities", interior]].map(([label, list]) => (list as typeof photos).length > 0 && (
                <div key={label as string} className="mt-5">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">{label as string}</h3>
                  <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {(list as typeof photos).map((p) => (
                      <li key={p.id} className="relative aspect-[4/3] overflow-hidden rounded-xl">
                        <a href={mediaUrl(p.storage_key)} target="_blank" rel="noopener"><Image src={mediaUrl(p.storage_key)} alt={p.alt} fill sizes="(min-width:640px) 33vw, 50vw" className="object-cover" /></a>{p.ai && <AiBadge />}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}
          <MarketplaceReviews reviews={v.marketplace_reviews} />
          <section className="mt-12 rounded-2xl bg-sand-100 p-6" aria-labelledby="pol-h">
            <h2 id="pol-h" className="text-xl text-forest-950">Good to know</h2>
            <ul className="mt-3 space-y-2 text-sm text-forest-900">
              <li>Minimum rental: {v.min_nights} nights.</li>
              <li>Mileage: {!settings.site.pricingConfirmed ? "the mileage allowance is confirmed with your quote" : v.included_miles_per_night == null ? "unlimited" : `${v.included_miles_per_night} miles per night included, then ${usd(v.extra_mile_cents, { cents: true })} per mile`}.</li>
              <li>{settings.booking.minDriverAge != null ? `Drivers must be ${settings.booking.minDriverAge}+ with a valid license` : "A valid driver's license is required"}{settings.booking.requireDriversLicense ? " (uploaded before pickup)" : ""}.</li>
              {(() => { const pu = (v.rules?.pickupTime as string) || settings.booking.pickupWindow, re = (v.rules?.returnTime as string) || settings.booking.returnWindow;
                return (pu || re) ? <li>{[pu && `Pickup ${pu}`, re && `return ${re}`].filter(Boolean).join(", ")}.</li> : null; })()}
              <li>Refundable security deposit{settings.site.pricingConfirmed && v.security_deposit_cents > 0 ? ` of ${usd(v.security_deposit_cents)}` : ""}{settings.payment.depositCollectDaysBefore === 0 ? ", collected at pickup" : ""}. It is returned within {settings.payment.depositReleaseHours} hours after drop-off, minus any fees owed.</li>
              {settings.booking.policiesApproved && settings.booking.fuelPolicyText && <li>{settings.booking.fuelPolicyText}</li>}
              <li>{settings.business.pickupLocationNote}</li>
              <li><Link className="underline" href="/policies">Read full rental policies</Link></li>
            </ul>
          </section>
        </article>
        <aside id="availability" className="scroll-mt-24 lg:sticky lg:top-24 lg:self-start">
          <BookingWidget slug={v.slug} minNights={v.min_nights} petsAllowed={(v.rules?.petsAllowed as boolean | null) ?? null} deliveryOffered={false}
            extras={extras} pricingConfirmed={settings.site.pricingConfirmed} bookingOpen={blockers.length === 0} initialStart={initialStart} initialEnd={initialEnd} showGenerator={settings.site.generatorClaimConfirmed || v.generator_hours_per_night != null} />
        </aside>
      </div>
    </>
  );
}
