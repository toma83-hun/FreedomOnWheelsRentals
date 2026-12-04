import type { MetadataRoute } from "next";

// Rendered per request: content, prices and SITE_MODE (indexing) change at runtime; builds need no database.
export const dynamic = "force-dynamic";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FreedomOnWheels Rentals",
    short_name: "FreedomOnWheels",
    description: "Luxury RV rentals direct from the owner — browse, book, pay and manage your trip.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait",
    background_color: "#fbf8f3",
    theme_color: "#1f3a2e",
    categories: ["travel", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My trips", url: "/account", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Owner dashboard", url: "/admin", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Our RVs", url: "/rvs", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
