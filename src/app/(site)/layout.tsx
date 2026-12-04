import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { PreviewBanner } from "@/components/ui";
import { getSettings } from "@/lib/settings";

// Rendered per request: content, prices and SITE_MODE (indexing) change at runtime; builds need no database.
export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const s = await getSettings();
  return (
    <>
      <PreviewBanner />
      {s.site.announcement && <div className="bg-sunset-500 px-4 py-2 text-center text-sm font-medium text-white">{s.site.announcement}</div>}
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter business={s.business} />
    </>
  );
}
