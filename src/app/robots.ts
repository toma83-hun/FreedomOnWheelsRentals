import type { MetadataRoute } from "next";
import { appUrl, siteMode } from "@/lib/settings";

// Rendered per request: content, prices and SITE_MODE (indexing) change at runtime; builds need no database.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  if (siteMode() !== "live") return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/api/", "/book/", "/pay/", "/login", "/register", "/mfa", "/reset"] }],
    sitemap: `${appUrl()}/sitemap.xml`,
    host: appUrl(),
  };
}
