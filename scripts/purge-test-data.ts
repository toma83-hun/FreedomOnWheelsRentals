/**
 * STAGING ONLY: removes every booking (with its payments, refunds, agreements, events, holds and uploaded files) and
 * every test account (@example.test), except the two preview logins (owner@example.test, guest@example.test).
 * Fleet, photos, prices, fees, settings, content and the owner's dashboard edits are kept.
 *
 *   npx tsx --conditions=react-server scripts/purge-test-data.ts --dry-run
 *   npx tsx --conditions=react-server scripts/purge-test-data.ts --confirm-staging
 *
 * Refuses to run unless SITE_MODE=preview, payments are not live, and APP_URL is not the public domain.
 */
import { loadEnv } from "./env";

loadEnv();

const KEEP = ["owner@example.test", "guest@example.test"];

async function main() {
  const dry = !process.argv.includes("--confirm-staging");
  const appUrl = process.env.APP_URL ?? "";
  if (process.env.SITE_MODE !== "preview" || process.env.PAYMENTS_MODE === "live" || process.env.ALLOW_LIVE_PAYMENTS === "yes" || /freedomonwheelsrentals\.com/i.test(appUrl)) {
    console.error("Refusing: this only runs against the private staging site (SITE_MODE=preview, simulated payments)."); process.exit(2);
  }
  const { q, one, tx, pool } = await import("../src/lib/db");
  const { deleteFile } = await import("../src/lib/storage");
  try {
    const users = await q<{ id: string; email: string }>("SELECT id, email FROM users WHERE email ILIKE '%@example.test' AND lower(email) <> ALL($1)", [KEEP]);
    const others = await one<{ n: number }>("SELECT count(*)::int n FROM users WHERE email NOT ILIKE '%@example.test'");
    const bookings = await one<{ n: number }>("SELECT count(*)::int n FROM bookings");
    const userIds = users.map((u) => u.id);
    const files = await q<{ storage_key: string }>(
      "SELECT storage_key FROM documents WHERE booking_id IS NOT NULL OR user_id = ANY($1::uuid[])", [userIds]);
    console.log(`${dry ? "[dry run] would remove" : "Removing"}: ${bookings?.n ?? 0} bookings, ${users.length} test accounts, ${files.length} uploaded files.`);
    console.log(`Kept: ${KEEP.join(", ")}; ${others?.n ?? 0} other (non-test) account(s) untouched.`);
    if (dry) return;

    await tx(async (c) => {
      await q("DELETE FROM refunds WHERE payment_id IN (SELECT id FROM payments)", [], c);
      await q("DELETE FROM payments", [], c);
      await q("DELETE FROM agreements", [], c);
      await q("DELETE FROM notifications WHERE booking_id IS NOT NULL OR user_id = ANY($1::uuid[])", [userIds], c);
      await q("DELETE FROM analytics_events WHERE booking_id IS NOT NULL", [], c);
      await q("DELETE FROM documents WHERE booking_id IS NOT NULL OR user_id = ANY($1::uuid[])", [userIds], c);
      await q("DELETE FROM occupancy WHERE booking_id IS NOT NULL", [], c);
      await q("DELETE FROM bookings", [], c);
      await q("DELETE FROM inquiries WHERE email ILIKE '%@example.test' OR user_id = ANY($1::uuid[])", [userIds], c);
      await q("DELETE FROM users WHERE id = ANY($1::uuid[])", [userIds], c);
    });
    let gone = 0;
    for (const f of files) { try { await deleteFile(f.storage_key); gone++; } catch { /* already missing */ } }
    console.log(`Done. ${gone} files deleted from storage.`);
  } finally { await pool.end(); }
}

main().catch((e) => { console.error(e); process.exit(1); });
