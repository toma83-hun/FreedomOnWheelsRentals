import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { LogoMark } from "@/components/brand";
import { AdminNav } from "./nav";

export const metadata = { title: { default: "Owner dashboard", template: "%s · Owner" }, robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="min-h-dvh bg-sand-50 lg:flex">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-sand-200 bg-white lg:flex">
        <Link href="/admin" className="flex items-center gap-2 px-5 py-5"><LogoMark className="h-8 w-8" /><span className="font-display text-lg font-semibold text-forest-900">Owner</span></Link>
        <AdminNav variant="side" />
        <div className="mt-auto border-t border-sand-200 p-4 text-xs text-muted">{admin.email}<div className="mt-2 flex gap-3"><Link href="/" className="underline">View site</Link><Link href="/logout" className="underline">Sign out</Link></div></div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-sand-200 bg-white/90 px-4 backdrop-blur lg:hidden">
          <Link href="/admin" className="flex items-center gap-2"><LogoMark className="h-7 w-7" /><span className="font-display font-semibold text-forest-900">Owner</span></Link>
          <Link href="/admin/more" className="text-sm font-medium text-forest-800">Menu</Link>
        </header>
        {process.env.SITE_MODE !== "live" && <div className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">Preview mode — test data, payments {process.env.PAYMENTS_MODE === "stripe" ? "in Stripe test mode" : "simulated"}.</div>}
        <main id="main">{children}</main>
        <AdminNav variant="bottom" />
      </div>
    </div>
  );
}
