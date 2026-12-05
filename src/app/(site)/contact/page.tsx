import { Breadcrumbs, JsonLd, PageHero } from "@/components/ui";
import { ContactForm } from "./form";
import { breadcrumbJsonLd, localBusinessJsonLd, pageMeta } from "@/lib/seo";
import { getSettings } from "@/lib/settings";
import { getVehicleBySlug } from "@/lib/booking";

export const generateMetadata = () => pageMeta({ title: "Contact Us", description: "Questions about renting a motorhome in San Diego County? Contact FreedomOnWheels Rentals directly.", path: "/contact" });

export default async function Contact({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = await getSettings();
  const date = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  const v = sp.rv ? await getVehicleBySlug(sp.rv) : null;
  const rv = v?.is_active ? v : null;
  return (
    <>
      <JsonLd data={localBusinessJsonLd(s.business)} />
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Contact", path: "/contact" }])} />
      <PageHero eyebrow="Get in touch" title="Contact us" intro="Questions, custom trips or dates you'd like to ask about? Send us a message and we'll reply personally.">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "Contact" }]} />
      </PageHero>
      <section className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.4fr_1fr]">
        <ContactForm rv={rv?.slug} rvName={rv ? `${rv.year ?? ""} ${rv.name}`.trim() : undefined} start={date(sp.start)} end={date(sp.end)} />
        <aside className="space-y-4 text-forest-900">
          <div className="card p-6">
            <h2 className="text-xl font-semibold">FreedomOnWheels Rentals</h2>
            <p className="mt-2 text-muted">{s.business.locality}, California</p>
            {s.business.phone && <p className="mt-3"><a className="font-medium underline" href={`tel:${s.business.phone.replace(/[^\d+]/g, "")}`}>{s.business.phone}</a></p>}
            {s.business.email && <p className="mt-1"><a className="font-medium underline" href={`mailto:${s.business.email}`}>{s.business.email}</a></p>}
            {s.business.hours && <p className="mt-3 text-sm text-muted">{s.business.hours}</p>}
            <p className="mt-4 text-sm text-muted">{s.business.pickupLocationNote}</p>
          </div>
          <div className="card p-6"><h2 className="text-lg font-semibold">Service area</h2><p className="mt-2 text-sm text-muted">{s.business.serviceArea.join(" · ")}</p></div>
        </aside>
      </section>
    </>
  );
}
