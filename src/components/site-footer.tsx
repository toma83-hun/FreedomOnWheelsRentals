import Link from "next/link";
import { Logo } from "./brand";
import type { BusinessSettings } from "@/lib/settings";

export function SiteFooter({ business, sections = {} }: { business: BusinessSettings; sections?: { guides?: boolean; blog?: boolean; reviews?: boolean } }) {
  const year = new Date().getFullYear();
  const social = Object.entries(business.social).filter(([, v]) => v);
  return (
    <footer className="mt-16 bg-forest-950 text-sand-200 sm:mt-20">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div className="col-span-2 space-y-4 lg:col-span-1">
          <Logo light />
          <p className="max-w-xs text-sm leading-relaxed text-sand-300">{business.slogan}</p>
          <p className="text-sm text-sand-300">Based in {business.locality}, California. Serving San Diego County & Southern California.</p>
        </div>
        <div>
          <h2 className="mb-4 font-sans text-xs font-semibold uppercase tracking-[0.2em] text-gold-400">Rent</h2>
          <ul className="space-y-2.5 text-sm">
            <li><Link className="hover:text-white" href="/rvs">Our RVs</Link></li>
            <li><Link className="hover:text-white" href="/how-it-works">How booking works</Link></li>
            <li><Link className="hover:text-white" href="/rv-rentals-san-diego">RV rentals in San Diego</Link></li>
            {sections.reviews && <li><Link className="hover:text-white" href="/reviews">Guest reviews</Link></li>}
            <li><Link className="hover:text-white" href="/install">Get the app</Link></li>
          </ul>
        </div>
        <div>
          <h2 className="mb-4 font-sans text-xs font-semibold uppercase tracking-[0.2em] text-gold-400">Explore</h2>
          <ul className="space-y-2.5 text-sm">
            {sections.guides && <li><Link className="hover:text-white" href="/guides">Travel guides</Link></li>}
            {sections.blog && <li><Link className="hover:text-white" href="/blog">Blog</Link></li>}
            <li><Link className="hover:text-white" href="/faq">FAQ</Link></li>
            <li><Link className="hover:text-white" href="/about">About us</Link></li>
            <li><Link className="hover:text-white" href="/contact">Contact</Link></li>
          </ul>
        </div>
        <div>
          <h2 className="mb-4 font-sans text-xs font-semibold uppercase tracking-[0.2em] text-gold-400">Contact</h2>
          <ul className="space-y-2.5 text-sm">
            {business.phone && <li><a className="hover:text-white" href={`tel:${business.phone.replace(/[^\d+]/g, "")}`}>{business.phone}</a></li>}
            {business.email && <li><a className="hover:text-white" href={`mailto:${business.email}`}>{business.email}</a></li>}
            <li><Link className="hover:text-white" href="/contact">Send us a message</Link></li>
          </ul>
          {social.length > 0 && (
            <ul className="mt-5 flex gap-3 text-sm">
              {social.map(([k, v]) => <li key={k}><a className="capitalize hover:text-white" href={v} rel="noopener me" target="_blank">{k}</a></li>)}
            </ul>
          )}
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-xs text-sand-300 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {year} {business.legalName}. All rights reserved.</p>
          <nav aria-label="Legal" className="flex flex-wrap gap-4">
            <Link className="hover:text-white" href="/policies">Rental policies</Link>
            <Link className="hover:text-white" href="/terms">Terms</Link>
            <Link className="hover:text-white" href="/privacy">Privacy</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
