import { Client } from "pg";
import { hash } from "@node-rs/argon2";
import { loadEnv } from "../../scripts/env";
import { passPreviewGate } from "./gate";

/** E2E logs in many times; clear login rate-limit counters on the LOCAL preview database first. */
export default async function globalSetup() {
  loadEnv();
  if (process.env.SITE_MODE === "live") throw new Error("Refusing to run E2E tests against a live site.");
  await passPreviewGate();
  if (!process.env.DATABASE_URL || process.env.E2E_BASE_URL) return;   // remote: never touch a local database
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query("DELETE FROM rate_limits");
  // Dedicated TEST admin for the MFA flow (reset each run so it starts without two-step verification).
  const pw = await hash("Mfa-Test-Admin-2026!", { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  await c.query(
    `INSERT INTO users(email, name, role, password_hash) VALUES ('mfa-admin@example.test', 'MFA test admin', 'admin', $1)
     ON CONFLICT ((lower(email))) DO UPDATE SET password_hash = EXCLUDED.password_hash, totp_enabled = false, totp_secret = NULL`, [pw]);
  await c.end();
}
