import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { LogoMark } from "@/components/brand";
import { AdminNav } from "./nav";

import type { Metadata } from "next";
export const metadata: Metadata = {
  title: { default: "Owner dashboard", template: "%s · Owner" }, robots: { index: false, follow: false },
  // Installs as its own home-screen app ("FOW Owner") that opens straight into the dashboard.
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "FOW Owner", statusBarStyle: "black-translucent" },
};
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="min-h-dvh bg-sand-50 lg:flex">
      <div className="hidden w-64 shrink-0 bg-forest-950 lg:block"><aside className="sticky top-0 flex h-dvh flex-col overflow-y-auto">
        <Link href="/admin" className="flex items-center gap-2.5 px-5 py-6"><LogoMark className="h-9 w-9" /><span className="leading-tight"><span className="block font-display text-lg text-white">Freedom<span className="italic text-gold-400">On</span>Wheels</span><span className="block text-[0.6rem] font-semibold uppercase tracking-[0.3em] text-sand-300">Owner</span></span></Link>
        <AdminNav variant="side" />
        <div className="mt-auto border-t border-white/10 p-4 text-xs text-sand-300">{admin.email}<div className="mt-2 flex gap-3"><Link href="/" className="underline hover:text-white">View site</Link><Link href="/logout" className="underline hover:text-white">Sign out</Link></div></div>
      </aside></div>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-forest-950 px-4 pt-[env(safe-area-inset-top)] text-white lg:hidden" style={{ boxSizing: "content-box" }}>
          <Link href="/admin" className="flex items-center gap-2"><LogoMark className="h-8 w-8" /><span className="font-display text-lg">Owner</span></Link>
          <Link href="/admin/more" className="rounded-full border border-white/25 px-3 py-1.5 text-sm font-medium">Menu</Link>
        </header>
        {process.env.SITE_MODE !== "live" && <div className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">Preview mode — test data, payments {process.env.PAYMENTS_MODE === "stripe" ? "in Stripe test mode" : "simulated"}.</div>}
        <main id="main">{children}</main>
        <AdminNav variant="bottom" />
      </div>
    </div>
  );
}
