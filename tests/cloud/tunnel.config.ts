/**
 * Runs the normal E2E suite as a remote reviewer would: through an HTTPS "tunnel" hostname and behind the preview
 * password gate. Used with a local stand-in for a Cloudflare quick tunnel (see tests/cloud/README.md):
 *   TUNNEL_STATE=<storage state with the gate cookie> E2E_BASE_URL=https://abc-def.trycloudflare.com \
 *     npx playwright test -c tests/cloud/tunnel.config.ts
 */
import base from "../../playwright.config";
import { defineConfig } from "@playwright/test";

const host = new URL(process.env.E2E_BASE_URL ?? "https://abc-def.trycloudflare.com").hostname;
const extra = {
  ignoreHTTPSErrors: true,               // the stand-in uses a self-signed certificate
  storageState: process.env.TUNNEL_STATE,
  launchOptions: { args: [`--host-resolver-rules=MAP ${host} 127.0.0.1`, "--no-proxy-server", "--ignore-certificate-errors"] }, // stand-in cert (also for the service worker)
};
export default defineConfig({
  ...base, testDir: "../e2e", globalSetup: "../e2e/global-setup.ts", outputDir: "../../test-results/tunnel-run", webServer: undefined,
  use: { ...base.use, ...extra, baseURL: `https://${host}` },
  projects: base.projects!.map((p) => ({ ...p, use: { ...p.use, ...extra } })),
});
