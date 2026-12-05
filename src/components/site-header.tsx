import Link from "next/link";
import { Logo } from "./brand";

/** Main navigation. Content sections (guides, blog, reviews) appear only once they have published content. */
export function SiteHeader({ availabilityHref, showGuides, account }: { availabilityHref: string; showGuides: boolean; account: { admin: boolean } | null }) {
  // Signed out: one clear "Sign in". Signed in: trips, the owner dashboard for admins, and sign out.
  const ACCOUNT = account
    ? [...(account.admin ? [{ href: "/admin", label: "Owner dashboard" }] : []), { href: "/account", label: "My trips" }, { href: "/logout", label: "Sign out" }]
    : [{ href: "/login", label: "Sign in" }];
  const NAV = [
    { href: "/rvs", label: "Our RVs" },
    { href: "/how-it-works", label: "How it works" },
    ...(showGuides ? [{ href: "/guides", label: "Guides" }] : []),
    { href: "/faq", label: "FAQ" },
    { href: "/contact", label: "Contact" },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur-md supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:h-[4.5rem]">
        <Link href="/" aria-label="FreedomOnWheels Rentals — home" className="min-w-0 shrink"><Logo /></Link>
        <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-full px-4 py-2 text-[0.92rem] font-medium text-forest-800 transition hover:bg-sand-50 hover:text-forest-950">{n.label}</Link>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link href={account ? (account.admin ? "/admin" : "/account") : "/login"} className="hidden rounded-full px-4 py-2 text-[0.92rem] font-medium text-forest-800 hover:bg-sand-50 md:inline-flex">{account ? (account.admin ? "Owner dashboard" : "My trips") : "Sign in"}</Link>
          <Link href={availabilityHref} className="btn btn-primary max-[339px]:!hidden whitespace-nowrap !px-4 !py-2 !text-sm !min-h-10 sm:!px-5"><span className="sm:hidden">Book</span><span className="hidden sm:inline">Book your dates</span></Link>
          <details className="group relative lg:hidden">
            <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full border border-line text-forest-900 [&::-webkit-details-marker]:hidden" aria-label="Open menu">
              <svg viewBox="0 0 24 24" className="h-5 w-5 group-open:hidden" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 8h16M4 16h16" /></svg>
              <svg viewBox="0 0 24 24" className="hidden h-5 w-5 group-open:block" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </summary>
            <nav aria-label="Mobile" className="absolute right-0 top-12 w-64 rounded-2xl border border-line bg-white p-2 shadow-[var(--shadow-lift)]">
              {[...NAV, { href: "/about", label: "About" }].map((n) => (
                <Link key={n.href} href={n.href} className="block rounded-xl px-4 py-3 text-base font-medium text-forest-900 hover:bg-sand-50">{n.label}</Link>
              ))}
              <div className="mt-1 border-t border-line pt-1">
                {ACCOUNT.map((n) => (
                  <Link key={n.href} href={n.href} className={`block rounded-xl px-4 py-3 text-base font-semibold hover:bg-sand-50 ${n.href === "/login" ? "text-sunset-700" : "text-forest-900"}`} data-testid={`menu-${n.href.slice(1)}`}>{n.label}</Link>
                ))}
              </div>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
