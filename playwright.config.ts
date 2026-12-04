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
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "off" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL ? undefined : { command: "npm run start", url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 },
});
