"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/admin", label: "Today", icon: "M3 12l9-8 9 8M5 10v10h14V10" },
  { href: "/admin/calendar", label: "Calendar & prices", short: "Calendar", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" },
  { href: "/admin/bookings", label: "Bookings", icon: "M5 4h14v16H5zM9 8h6M9 12h6M9 16h4" },
  { href: "/admin/fleet", label: "Fleet & photos", short: "Fleet", icon: "M3 15V8a2 2 0 012-2h11l4 4v5H3zM7 18a2 2 0 100-4 2 2 0 000 4zM17 18a2 2 0 100-4 2 2 0 000 4z" },
  { href: "/admin/pricing", label: "Pricing", icon: "M12 3v18M17 7H9.5a3 3 0 000 6h5a3 3 0 010 6H7" },
  { href: "/admin/finance", label: "Finance", icon: "M4 19V9M10 19V5M16 19v-7M22 19H2" },
  { href: "/admin/customers", label: "Customers", icon: "M16 19v-1a4 4 0 00-8 0v1M12 11a3 3 0 100-6 3 3 0 000 6z" },
  { href: "/admin/inquiries", label: "Inquiries", icon: "M4 5h16v11H8l-4 4z" },
  { href: "/admin/content", label: "Website", icon: "M4 5h16v14H4zM4 9h16" },
  { href: "/admin/agreements", label: "Agreements", icon: "M7 3h7l5 5v13H7zM14 3v5h5M10 14h6M10 18h4" },
  { href: "/admin/analytics", label: "Analytics", icon: "M4 19l5-6 4 3 7-9" },
  { href: "/admin/settings", label: "Settings", icon: "M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1l2-1.6-2-3.4-2.4 1a7 7 0 00-1.7-1L14.5 3h-5l-.3 2.6a7 7 0 00-1.7 1l-2.4-1-2 3.4 2 1.6a7 7 0 000 2l-2 1.6 2 3.4 2.4-1a7 7 0 001.7 1l.3 2.4h5l.3-2.6a7 7 0 001.7-1l2.4 1 2-3.4-2-1.6c.1-.3.1-.7.1-1z" },
];
const BOTTOM = ["/admin", "/admin/calendar", "/admin/bookings", "/admin/fleet"];
const GROUPS: [string, string[]][] = [["Run", ["/admin", "/admin/calendar", "/admin/bookings", "/admin/inquiries"]], ["Offer", ["/admin/fleet", "/admin/pricing", "/admin/content", "/admin/agreements"]], ["Business", ["/admin/finance", "/admin/customers", "/admin/analytics", "/admin/settings"]]];
type Item = { href: string; label: string; short?: string; icon: string };

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

export function AdminNav({ variant }: { variant: "side" | "bottom" }) {
  const path = usePathname();
  const active = (h: string) => (h === "/admin" ? path === "/admin" : path.startsWith(h));
  if (variant === "side") {
    return (
      <nav aria-label="Owner" className="flex flex-col gap-5 px-3">
        {GROUPS.map(([g, hrefs]) => (
          <div key={g}>
            <p className="px-3 pb-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-sand-300/70">{g}</p>
            <div className="flex flex-col gap-0.5">{(ITEMS as Item[]).filter((i) => hrefs.includes(i.href)).map((i) => (
              <Link key={i.href} href={i.href} aria-current={active(i.href) ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${active(i.href) ? "bg-white/12 text-white" : "text-sand-200 hover:bg-white/5 hover:text-white"}`}><Icon d={i.icon} />{i.label}</Link>
            ))}</div>
          </div>
        ))}
      </nav>
    );
  }
  return (
    <nav aria-label="Owner quick" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-sand-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
      {(ITEMS as Item[]).filter((i) => BOTTOM.includes(i.href)).map((i) => (
        <Link key={i.href} href={i.href} aria-current={active(i.href) ? "page" : undefined} className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.68rem] font-medium ${active(i.href) ? "text-sunset-700" : "text-forest-800"}`}><Icon d={i.icon} />{i.short ?? i.label}</Link>
      ))}
      <Link href="/admin/more" className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.68rem] font-medium ${path === "/admin/more" ? "text-sunset-700" : "text-forest-800"}`}><Icon d="M5 12h.01M12 12h.01M19 12h.01" />More</Link>
    </nav>
  );
}

export function MoreMenu() {
  return (
    <ul className="grid grid-cols-2 gap-3">
      {ITEMS.map((i) => <li key={i.href}><Link href={i.href} className="card flex min-h-20 items-center gap-3 p-4 font-medium text-forest-900"><Icon d={i.icon} />{i.label}</Link></li>)}
      <li><Link href="/" className="card flex min-h-20 items-center gap-3 p-4 font-medium text-forest-900">View website</Link></li>
      <li><Link href="/logout" className="card flex min-h-20 items-center gap-3 p-4 font-medium text-forest-900">Sign out</Link></li>
    </ul>
  );
}
