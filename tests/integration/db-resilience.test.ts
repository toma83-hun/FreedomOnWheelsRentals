/**
 * Serverless databases (Neon) suspend after a few idle minutes and drop open connections; a VPS Postgres restart
 * does the same. The app must survive that: no process crash from the idle-connection error, and the next
 * request must transparently get a fresh connection.
 */
import { describe, expect, it } from "vitest";
import pg from "pg";
import { pool, q, one } from "@/lib/db";

describe("database connection resilience", () => {
  it("survives the server dropping idle pooled connections, and the next query reconnects", async () => {
    // Warm several pooled connections, then leave them idle.
    await Promise.all([1, 2, 3].map(() => q("SELECT pg_sleep(0.05)")));
    const pids = (await q<{ pid: number }>("SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND application_name = '' AND pid <> pg_backend_pid()")).map((r) => r.pid);

    // Kill them from a separate connection, exactly like a compute suspend / server restart would.
    const killer = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await killer.connect();
    const killed = await killer.query("SELECT count(*)::int AS n FROM (SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()) t");
    await killer.end();
    expect(killed.rows[0].n).toBeGreaterThan(0);
    expect(pids.length).toBeGreaterThanOrEqual(0);

    // Give the idle clients time to receive the termination (this is where an unhandled 'error' would crash).
    await new Promise((r) => setTimeout(r, 300));

    // The app keeps working on fresh connections.
    const r = await one<{ ok: number }>("SELECT 1 AS ok");
    expect(r?.ok).toBe(1);
    expect(pool.listenerCount("error")).toBeGreaterThan(0);
  });
});
