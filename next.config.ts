import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";
// Private preview image only (docker-compose.preview.yml passes PREVIEW_HTTP_BUILD=yes): served over plain http on a
// home network, so browsers must not be told to upgrade requests to https (they exempt only localhost). Real
// deployments never set it: their builds keep upgrade-insecure-requests and HSTS.
const httpPreviewBuild = process.env.PREVIEW_HTTP_BUILD === "yes";
const httpsOnly = isProd && !httpPreviewBuild;

// Content Security Policy. Payments use Stripe-hosted Checkout (a redirect), so no third-party scripts are needed.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://checkout.stripe.com",
  "object-src 'none'",
  "worker-src 'self'",
  "manifest-src 'self'",
  ...(httpsOnly ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(httpsOnly ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
];

const nextConfig: NextConfig = {
  // Cache Components is off: the app is DB-driven and uses classic ISR (revalidate) for public pages
  // and dynamic rendering for authenticated pages. See docs/DECISIONS.md.
  poweredByHeader: false,
  output: "standalone",
  // storage.ts resolves STORAGE_DIR at runtime, which makes the file tracer copy the whole project into the
  // production bundle (docs, tests, backups...). None of that is needed at runtime. Keep these patterns to
  // top-level folders whose names cannot occur inside packages ("src" or "scripts" would match package files).
  outputFileTracingExcludes: { "*": ["./docs/**", "./deliverables/**", "./tests/**", "./storage/**", "./backups/**", "./test-results/**", "./playwright-report/**", "./.git/**"] },
  serverExternalPackages: ["@node-rs/argon2", "pg", "sharp", "web-push", "nodemailer", "pdf-lib", "qrcode"],
  // proxyClientMaxBodySize: src/proxy.ts makes Next buffer request bodies (default cap 10 MB); keep it in step
  // with the 12 MB Server Action limit so 11 MB photo uploads are never truncated.
  experimental: { serverActions: { bodySizeLimit: "12mb" }, proxyClientMaxBodySize: "12mb" },
  // No on-the-fly image resizing (it can exhaust memory on a 1 GB server): uploads are resized once into
  // fixed widths and this loader picks one. The built-in optimizer endpoint is therefore unused.
  images: { loader: "custom", loaderFile: "./src/lib/image-loader.ts", deviceSizes: [480, 960, 1600, 2000], imageSizes: [240] },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] },
      { source: "/(admin|account|api)/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }, { key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
