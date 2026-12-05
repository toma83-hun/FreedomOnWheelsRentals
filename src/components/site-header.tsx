import Link from "next/link";
import { Logo } from "./brand";

/** Main navigation. Content sections (guides, blog, reviews) appear only once they have published content. */
export function SiteHeader({ availabilityHref, showGuides }: { availabilityHref: string; showGuides: boolean }) {
  const NAV = [
    { href: "/rvs", label: "Our RVs" },
    { href: "/how-it-works", label: "How it works" },
    ...(showGuides ? [{ href: "/guides", label: "Travel guides" }] : []),
    { href: "/faq", label: "FAQ" },
    { href: "/about", label: "About" },
    { href: "/contact", label: "Contact" },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-sand-200/70 bg-sand-50/85 backdrop-blur-md supports-[backdrop-filter]:bg-sand-50/70">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:h-20">
        <Link href="/" aria-label="FreedomOnWheels Rentals — home" className="min-w-0 shrink"><Logo /></Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-full px-3.5 py-2 text-[0.95rem] font-medium text-forest-800 transition hover:bg-sand-100">{n.label}</Link>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          <Link href="/account" className="hidden rounded-full px-3.5 py-2 text-[0.95rem] font-medium text-forest-800 hover:bg-sand-100 sm:inline-flex">My trips</Link>
          <Link href={availabilityHref} className="btn btn-primary max-[339px]:!hidden whitespace-nowrap !px-3.5 !py-2.5 text-sm sm:!px-5"><span className="sm:hidden">Dates</span><span className="hidden sm:inline">Check availability</span></Link>
          <details className="group relative lg:hidden">
            <summary className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-full border border-sand-300 [&::-webkit-details-marker]:hidden" aria-label="Open menu">
              <svg viewBox="0 0 24 24" className="h-5 w-5 group-open:hidden" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
              <svg viewBox="0 0 24 24" className="hidden h-5 w-5 group-open:block" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </summary>
            <nav aria-label="Mobile" className="absolute right-0 top-14 w-64 rounded-2xl border border-sand-200 bg-white p-2 shadow-xl">
              {[...NAV, { href: "/account", label: "My trips" }].map((n) => (
                <Link key={n.href} href={n.href} className="block rounded-xl px-4 py-3 text-base font-medium text-forest-900 hover:bg-sand-100">{n.label}</Link>
              ))}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
