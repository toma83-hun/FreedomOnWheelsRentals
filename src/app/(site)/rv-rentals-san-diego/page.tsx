import Link from "next/link";
import { Breadcrumbs, JsonLd, PageHero } from "@/components/ui";
import { VehicleCard } from "@/components/vehicle-card";
import { allInPrices, listActiveVehicles } from "@/lib/booking";
import { vehiclePhotos } from "@/lib/content";
import { breadcrumbJsonLd, localBusinessJsonLd, pageMeta } from "@/lib/seo";
import { getSettings } from "@/lib/settings";

export const generateMetadata = () => pageMeta({
  title: "RV Rentals in San Diego County — Direct from the Owner",
  description: "Class A motorhome rentals for San Diego, Carlsbad, Oceanside, Escondido and North County. Pick up in San Marcos, CA. Starlink, solar power and transparent direct pricing.",
  path: "/rv-rentals-san-diego",
});

export default async function SanDiego() {
  const [s, vehicles] = await Promise.all([getSettings(), listActiveVehicles()]);
  const allIn = await allInPrices(vehicles);
  const pricingConfirmed = (await getSettings()).site.pricingConfirmed;
  const photos = await vehiclePhotos(vehicles.map((v) => v.id));
  return (
    <>
      <JsonLd data={localBusinessJsonLd(s.business)} />
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "RV rentals in San Diego", path: "/rv-rentals-san-diego" }])} />
      <PageHero eyebrow="San Diego County" title="RV rentals in San Diego County" intro="Rent a luxury Class A motorhome directly from a local, owner-operated company in San Marcos — central to North County and an easy drive from the rest of San Diego.">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "RV rentals in San Diego" }]} />
      </PageHero>
      <section className="mx-auto grid max-w-7xl gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="prose-fow">
          <h2>Local pickup in North County</h2>
          <p>Our motorhomes are based in San Marcos, in the heart of North County San Diego. That makes us a convenient choice if you live in or are visiting Carlsbad, Oceanside, Escondido, Vista, San Marcos or the surrounding communities — and you can be on Interstate 15 or State Route 78 within minutes of pickup.</p>
          <h2>Why rent from a local owner</h2>
          <ul>
            <li><strong>Direct pricing.</strong> Book on our website and you won't pay a marketplace service fee. Every fee is shown in your quote.</li>
            <li><strong>A real walkthrough.</strong> We hand over the keys personally and show you every system before you leave.</li>
            <li><strong>Local knowledge.</strong> Ask us about routes to the desert, mountains and coast — we travel them ourselves.</li>
          </ul>
          <h2>Built for Southern California trips</h2>
          <p>From Joshua Tree and Anza-Borrego to Big Bear and the beaches, many of the region's best campsites have limited or no hookups. Our Fleetwood Fortis carries solar power, dual 3,000-watt inverters and a 100-gallon fresh water tank, plus Starlink so you stay connected.</p>
          <h2>Popular trips from San Diego</h2>
          <ul>
            <li>Desert getaways — Joshua Tree and Anza-Borrego</li>
            <li>Mountain escapes — Big Bear and the San Bernardino Mountains</li>
            <li>Coastal camping along Southern California's beaches</li>
            <li>Longer road trips — Grand Canyon, Zion and Yosemite</li>
            <li>Festival season in the Coachella Valley (ask us about event rentals)</li>
          </ul>
          <p><Link href="/guides">Browse our travel guides</Link> or <Link href="/contact">ask us for trip ideas</Link>.</p>
        </div>
        <div className="space-y-6">
          {vehicles.map((v) => <VehicleCard key={v.id} v={v} allIn={allIn.get(v.id)} photo={photos.find((p) => p.vehicle_id === v.id)} showPrice={pricingConfirmed} />)}
        </div>
      </section>
    </>
  );
}
