/* Loads KEY=VALUE lines from the file named by SECRETS_FILE into process.env.
 *
 * Why: Google Secret Manager's free tier covers 6 active secret versions; this app has ~10 secrets. Storing them
 * all in ONE secret (an env-format file) that Cloud Run mounts at e.g. /secrets/app.env keeps that at $0 and keeps
 * secrets out of the service's plain environment settings. On a VPS SECRETS_FILE is unset and this does nothing.
 *
 * Rules: variables already set in the environment win (explicit settings are never overridden); blank lines and
 * # comments are ignored; values may be wrapped in single or double quotes. Values are never logged.
 */
import { existsSync, readFileSync } from "node:fs";

export function parseEnv(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"') && v.length >= 2) || (v.startsWith("'") && v.endsWith("'") && v.length >= 2)) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

export function loadSecretsFile(path = process.env.SECRETS_FILE) {
  if (!path) return 0;
  if (!existsSync(path)) throw new Error(`SECRETS_FILE is set but ${path} does not exist`);
  let text;
  try { text = readFileSync(path, "utf8"); } catch (e) {
    if (e.code === "EACCES") throw new Error(`SECRETS_FILE ${path} is not readable by this process (user id ${process.getuid?.()}): fix the file's permissions or run the container with --user`);
    throw e;
  }
  let n = 0;
  for (const [k, v] of Object.entries(parseEnv(text))) {
    if (process.env[k] === undefined) { process.env[k] = v; n++; }
  }
  return n;
}
