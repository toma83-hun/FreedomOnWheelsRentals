import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run in a real (headless) browser against a running app with a seeded database.
 *   npm run build && npm run start   (or let Playwright start it)   then   npm run test:e2e
 * Uses TEST accounts created by `npm run db:seed`. Never point this at production.
 */
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  timeout: 60_000,
  workers: 1,
  // Against a password-gated preview (e.g. staging): set E2E_BASE_URL and E2E_PREVIEW_PASSWORD. Global setup then
  // passes the gate once and every browser context starts with that cookie (tests/e2e/gate.ts).
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "off",
         storageState: process.env.E2E_PREVIEW_PASSWORD ? "test-results/gate-state.json" : undefined,
         // Remote targets from a machine that reaches the internet through an HTTPS proxy.
         proxy: process.env.E2E_BASE_URL && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL ? undefined : { command: "npm run start", url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
});
