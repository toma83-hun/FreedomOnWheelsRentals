import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/stubs/empty.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    env: {
      APP_SECRET: "test-secret-test-secret-test-secret-0000",
      // Integration tests run against a SEPARATE throwaway database, never the dev or production one.
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://fow:fow_dev_password@localhost:5432/fow_test",
      PAYMENTS_MODE: "simulated",
      SITE_MODE: "preview",
      // Smaller than the 8-request concurrency test: any query that needs a second pool connection inside a
      // transaction would deadlock (or trip the guard in db.ts) instead of passing by luck.
      DB_POOL_MAX: "4",
      DB_CONNECT_TIMEOUT_MS: "5000",
    },
    fileParallelism: false,
    testTimeout: 20000,
  },
});
