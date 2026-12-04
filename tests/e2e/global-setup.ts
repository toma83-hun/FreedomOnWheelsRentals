import { Client } from "pg";
import { loadEnv } from "../../scripts/env";

/** E2E logs in many times; clear login rate-limit counters on the LOCAL preview database first. */
export default async function globalSetup() {
  loadEnv();
  if (process.env.SITE_MODE === "live") throw new Error("Refusing to run E2E tests against a live site.");
  if (!process.env.DATABASE_URL) return;
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query("DELETE FROM rate_limits");
  await c.end();
}
