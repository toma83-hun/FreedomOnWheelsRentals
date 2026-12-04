import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, type PoolClient, type QueryResultRow } from "pg";

declare global {
  var __fowPool: Pool | undefined;
}

function makePool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return new Pool({
    connectionString: url,
    max: Number(process.env.DB_POOL_MAX) || 10,
    // If the pool is ever exhausted, fail the request after 10 s instead of hanging forever.
    connectionTimeoutMillis: Number(process.env.DB_CONNECT_TIMEOUT_MS) || 10_000, // blank or 0 never means "wait forever"
    idleTimeoutMillis: 30_000,
  });
}

function realPool(): Pool {
  if (globalThis.__fowPool) return globalThis.__fowPool;
  const p = makePool();
  // An IDLE pooled connection can be closed by the server at any time: Neon suspends its compute after a few
  // idle minutes, and a Postgres restart does the same. pg reports that as an 'error' event on the pool; with
  // no listener Node would crash the whole process. The pool already discards the dead connection, and the
  // next query opens a fresh one, so logging is all that is needed here.
  p.on("error", (err) => console.warn("database: idle connection closed by server:", (err as Error).message));
  return (globalThis.__fowPool = p);
}

/**
 * Lazily-connected pool: nothing touches DATABASE_URL until the first query, so `next build`
 * (and importing this module) works without a database or secrets.
 */
export const pool: Pool = new Proxy({} as Pool, {
  get(_t, prop) {
    const p = realPool();
    const v = Reflect.get(p, prop, p);
    return typeof v === "function" ? v.bind(p) : v;
  },
});

// Return DATE columns as 'YYYY-MM-DD' strings (no timezone shifting).
import pg from "pg";
pg.types.setTypeParser(1082, (v) => v);

export type Db = Pool | PoolClient;

/**
 * Inside tx(), every query must use the transaction's client. A query on the shared pool from inside a
 * transaction needs a SECOND connection while the first is held: with N such requests at once and a pool of
 * N, every request waits forever (the whole site stops). Tests and development fail loudly; production logs.
 */
const txClient = new AsyncLocalStorage<PoolClient>();
let warnedNestedPool = false;
function assertNotInsideTx(what: string) {
  if (!txClient.getStore()) return;
  const msg = `${what} on the shared pool inside a transaction: pass the transaction client instead (pool deadlock risk).`;
  if (process.env.NODE_ENV !== "production") throw new Error(msg);
  if (!warnedNestedPool) { warnedNestedPool = true; console.warn(msg, new Error().stack); }
}

export async function q<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = [], db: Db = pool): Promise<T[]> {
  if (db === pool) assertNotInsideTx("Query");
  const r = await db.query<T>(sql, params as never[]);
  return r.rows;
}

export async function one<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = [], db: Db = pool): Promise<T | null> {
  const rows = await q<T>(sql, params, db);
  return rows[0] ?? null;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>, isolation: "READ COMMITTED" | "SERIALIZABLE" = "READ COMMITTED"): Promise<T> {
  assertNotInsideTx("Nested transaction");
  const c = await pool.connect();
  try {
    await c.query(`BEGIN ISOLATION LEVEL ${isolation}`);
    const out = await txClient.run(c, () => fn(c));
    await c.query("COMMIT");
    return out;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Postgres error helpers */
export function isExclusionViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "23P01";
}
export function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "23505";
}
