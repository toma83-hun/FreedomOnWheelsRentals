import type { Metadata } from "next";
import { appUrl, siteMode, type BusinessSettings } from "./settings";

export const BRAND = "FreedomOnWheels Rentals";

export function pageMeta(opts: { title: string; description: string; path: string; image?: string; noindex?: boolean; type?: "website" | "article" }): Metadata {
  const url = `${appUrl()}${opts.path}`;
  const noindex = opts.noindex || siteMode() !== "live";
  // The layout template appends " | FreedomOnWheels Rentals"; titles that already name the brand are used as-is.
  const branded = /freedomonwheels/i.test(opts.title);
  const full = branded ? opts.title : `${opts.title} | ${BRAND}`;
  return {
    title: branded ? { absolute: opts.title } : opts.title,
    description: opts.description,
    alternates: { canonical: url },
    openGraph: { title: full, description: opts.description, url, siteName: BRAND, type: opts.type ?? "website", locale: "en_US", images: [{ url: opts.image ?? "/og-default.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title: full, description: opts.description },
    robots: noindex ? { index: false, follow: false } : { index: true, follow: true },
  };
}

export function localBusinessJsonLd(b: BusinessSettings) {
  const base = appUrl();
  const sameAs = Object.values(b.social).filter(Boolean);
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": ["AutoRental", "LocalBusiness"],
    "@id": `${base}/#business`,
    name: b.name,
    legalName: b.legalName,
    slogan: b.slogan,
    url: base,
    logo: `${base}/icons/icon-512.png`,
    image: `${base}/og-default.png`,
    description: "Direct, owner-operated luxury RV and Class A motorhome rentals from San Marcos, California, serving San Diego County and Southern California.",
    areaServed: b.serviceArea.map((name) => ({ "@type": "Place", name })),
    address: { "@type": "PostalAddress", addressLocality: b.locality, addressRegion: b.region, addressCountry: b.country, ...(b.streetAddress ? { streetAddress: b.streetAddress } : {}), ...(b.postalCode ? { postalCode: b.postalCode } : {}) },
  };
  if (b.phone) ld.telephone = b.phone;
  if (b.email) ld.email = b.email;
  if (sameAs.length) ld.sameAs = sameAs;
  if (b.latitude && b.longitude) ld.geo = { "@type": "GeoCoordinates", latitude: b.latitude, longitude: b.longitude };
  return ld;
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${appUrl()}${it.path}` })),
  };
}

export function faqJsonLd(faqs: { question: string; answer: string }[]) {
  return { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })) };
}
