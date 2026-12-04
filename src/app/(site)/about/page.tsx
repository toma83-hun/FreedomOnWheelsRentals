import Link from "next/link";
import { Breadcrumbs, JsonLd, PageHero } from "@/components/ui";
import { getBlocks } from "@/lib/content";
import { renderMarkdown } from "@/lib/markdown";
import { breadcrumbJsonLd, localBusinessJsonLd, pageMeta } from "@/lib/seo";
import { getSettings } from "@/lib/settings";

export const generateMetadata = () => pageMeta({ title: "About FreedomOnWheels Rentals", description: "FreedomOnWheels Rentals is a small, owner-operated RV rental company in San Marcos, California, serving San Diego County and Southern California.", path: "/about" });

export default async function About() {
  const [b, s] = await Promise.all([getBlocks("about."), getSettings()]);
  return (
    <>
      <JsonLd data={localBusinessJsonLd(s.business)} />
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "About", path: "/about" }])} />
      <PageHero eyebrow="About us" title={b["about.title"] ?? "About us"}><Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "About" }]} /></PageHero>
      <section className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
        <div className="prose-fow" dangerouslySetInnerHTML={{ __html: renderMarkdown(b["about.body"] ?? "") }} />
        <Link href="/rvs" className="btn btn-primary mt-8">Meet the fleet</Link>
      </section>
    </>
  );
}
