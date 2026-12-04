import { Breadcrumbs, PageHero } from "@/components/ui";
import { publishedTestimonials } from "@/lib/content";
import { pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta({ title: "Guest Reviews", description: "Reviews from guests who rented a motorhome from FreedomOnWheels Rentals.", path: "/reviews" });

export default async function Reviews() {
  const list = await publishedTestimonials(100);
  return (
    <>
      <PageHero eyebrow="Guests" title="Guest reviews" intro="Every review shown here is from a real guest and is published with their permission."><Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "Reviews" }]} /></PageHero>
      <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
        {list.length === 0 ? <p className="text-lg text-muted">Reviews from our direct-booking guests will appear here.</p> : (
          <div className="columns-1 gap-6 md:columns-2">
            {list.map((t) => (
              <figure key={t.id} className="card mb-6 break-inside-avoid p-7">
                {t.rating && <p className="text-gold-400" aria-label={`${t.rating} out of 5 stars`}>{"★".repeat(t.rating)}</p>}
                <blockquote className="mt-2 leading-relaxed text-forest-900">“{t.body}”</blockquote>
                <figcaption className="mt-4 text-sm text-muted">{t.author_name}{t.location ? `, ${t.location}` : ""}{t.trip_date ? ` · ${t.trip_date.slice(0, 7)}` : ""}<span className="block text-xs">{t.source}</span></figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
