import { Breadcrumbs, JsonLd, PageHero } from "@/components/ui";
import { q } from "@/lib/db";
import { breadcrumbJsonLd, faqJsonLd, pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta({ title: "RV Rental FAQ", description: "Answers to common questions about renting a motorhome directly from FreedomOnWheels Rentals in San Diego County: booking, payments, deposits, amenities and policies.", path: "/faq" });

export default async function Faq() {
  const faqs = await q<{ id: string; category: string; question: string; answer: string }>("SELECT * FROM faqs WHERE is_published ORDER BY sort_order");
  const cats = [...new Set(faqs.map((f) => f.category))];
  return (
    <>
      <JsonLd data={faqJsonLd(faqs)} />
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "FAQ", path: "/faq" }])} />
      <PageHero eyebrow="Help" title="Frequently asked questions"><Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "FAQ" }]} /></PageHero>
      <section className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
        {cats.map((c) => (
          <div key={c} className="mb-10">
            <h2 className="mb-4 text-2xl font-semibold text-forest-900">{c}</h2>
            <div className="divide-y divide-sand-200 overflow-hidden rounded-2xl border border-sand-200 bg-white">
              {faqs.filter((f) => f.category === c).map((f) => (
                <details key={f.id} className="group px-5 py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-forest-900 [&::-webkit-details-marker]:hidden">
                    {f.question}<span aria-hidden="true" className="text-xl text-sunset-500 transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 leading-relaxed text-muted">{f.answer}</p>
                </details>
              ))}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
