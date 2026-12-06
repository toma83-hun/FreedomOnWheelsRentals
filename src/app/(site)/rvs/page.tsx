import { getSettings } from "@/lib/settings";
import { VehicleCard } from "@/components/vehicle-card";
import { Breadcrumbs, JsonLd, PageHero } from "@/components/ui";
import { allInPrices, listActiveVehicles } from "@/lib/booking";
import { vehiclePhotos } from "@/lib/content";
import { breadcrumbJsonLd, pageMeta } from "@/lib/seo";
import { appUrl } from "@/lib/settings";
import { nextAvailable } from "@/lib/storefront";

export const generateMetadata = () => pageMeta({
  title: "Our RVs — Class A Motorhome Rentals in San Diego County",
  description: "Browse FreedomOnWheels Rentals' owner-maintained Class A motorhomes available for rent from San Marcos, CA. Live availability and instant itemized quotes.",
  path: "/rvs",
});

export default async function Fleet() {
  const vehicles = await listActiveVehicles();
  const allIn = await allInPrices(vehicles);
  const s = await getSettings();
  const pricingConfirmed = s.site.pricingConfirmed;
  const photos = await vehiclePhotos(vehicles.map((v) => v.id));
  const available = await Promise.all(vehicles.map((v) => nextAvailable(v, s.pricing.minLeadDays)));
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Our RVs", path: "/rvs" }])} />
      <JsonLd data={{ "@context": "https://schema.org", "@type": "ItemList", itemListElement: vehicles.map((v, i) => ({ "@type": "ListItem", position: i + 1, url: `${appUrl()}/rvs/${v.slug}`, name: `${v.year ?? ""} ${v.name}`.trim() })) }} />
      <PageHero title="Our motorhomes" intro="Owned and maintained by us. Open one for photos, specifications, live availability and an itemized quote.">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "Our RVs" }]} />
      </PageHero>
      <section className={`mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:px-6 ${vehicles.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {vehicles.map((v, i) => <VehicleCard key={v.id} v={v} allIn={allIn.get(v.id)} wide={vehicles.length === 1} photo={photos.find((p) => p.vehicle_id === v.id)} showPrice={pricingConfirmed} priority={i === 0} available={available[i]} />)}
        {vehicles.length === 0 && <p className="text-muted">Our fleet listings are being updated. Please check back soon or contact us.</p>}
      </section>
    </>
  );
}
