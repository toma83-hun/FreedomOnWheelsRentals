/* Applies db/migrations/*.sql in order, once each, inside a transaction.
 * Plain JavaScript (no build step) so it also runs from the small production image:
 *   docker compose run --rm app node scripts/migrate.mjs
 * Locally: npm run db:migrate (reads .env.local, or the file named by ENV_FILE). */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { loadSecretsFile } from "./load-secrets.mjs";

const envFile = process.env.ENV_FILE ?? ".env.local";
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
}

loadSecretsFile(); // Cloud Run job: secrets mounted as one file (no-op when SECRETS_FILE is unset)

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await c.connect();
  await c.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const done = new Set((await c.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  let applied = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    if (done.has(f)) continue;
    process.stdout.write(`applying ${f} ... `);
    await c.query("BEGIN");
    try {
      await c.query(readFileSync(join(dir, f), "utf8"));
      await c.query("INSERT INTO schema_migrations(name) VALUES ($1)", [f]);
      await c.query("COMMIT");
      console.log("ok");
      applied++;
    } catch (e) {
      await c.query("ROLLBACK");
      console.error("FAILED");
      throw e;
    }
  }
  console.log(applied ? `${applied} migration(s) applied` : "database is up to date");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await c.end().catch(() => {});
}
