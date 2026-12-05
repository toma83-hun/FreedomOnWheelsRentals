import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { PreviewBanner } from "@/components/ui";
import { getSettings } from "@/lib/settings";
import { availabilityHref } from "@/lib/storefront";
import { publishedPosts, publishedTestimonials } from "@/lib/content";
import { getUser } from "@/lib/auth";

// Rendered per request: content, prices and SITE_MODE (indexing) change at runtime; builds need no database.
export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [s, href, guides, blog, reviews, user] = await Promise.all([getSettings(), availabilityHref(), publishedPosts("guide"), publishedPosts("blog"), publishedTestimonials(1), getUser()]);
  return (
    <>
      <PreviewBanner />
      {s.site.announcement && <div className="bg-sunset-500 px-4 py-2 text-center text-sm font-medium text-white">{s.site.announcement}</div>}
      <SiteHeader availabilityHref={href} showGuides={guides.length > 0} account={user ? { admin: user.role === "admin" } : null} />
      <main id="main">{children}</main>
      <SiteFooter business={s.business} sections={{ guides: guides.length > 0, blog: blog.length > 0, reviews: reviews.length > 0 }} />
    </>
  );
}
