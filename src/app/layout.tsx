import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";
import { appUrl, siteMode } from "@/lib/settings";
import { PwaRegister } from "@/components/pwa-register";

const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap", axes: ["opsz", "SOFT"] });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

// Built per request (not at image build time) so the permanent origin from APP_URL and SITE_MODE are always current.
export function generateMetadata(): Metadata {
  return {
  metadataBase: new URL(appUrl()),
  title: { default: "FreedomOnWheels Rentals | Luxury RV Rentals in San Diego County", template: "%s | FreedomOnWheels Rentals" },
  description: "Owner-operated luxury Class A motorhome rentals from San Marcos, California. Book direct for transparent pricing — serving San Diego County and Southern California.",
  applicationName: "FreedomOnWheels",
  appleWebApp: { capable: true, title: "FreedomOnWheels", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icons/favicon-32.png", sizes: "32x32" }], apple: "/icons/apple-touch-icon.png" },
  robots: siteMode() === "live" ? { index: true, follow: true } : { index: false, follow: false },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
  },
  formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  themeColor: "#1f3a2e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-US" className={`${fraunces.variable} ${inter.variable}`}>
      <body className="min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-full focus:bg-forest-900 focus:px-4 focus:py-2 focus:text-white">Skip to content</a>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
