/* Production entry point (Docker image CMD). Loads the optional secrets file, then starts the Next.js server.
 * Identical behaviour to `node server.js` when SECRETS_FILE is unset (VPS). */
import { loadSecretsFile } from "./load-secrets.mjs";

const n = loadSecretsFile();
if (n) console.log(`loaded ${n} settings from SECRETS_FILE`);
await import("../server.js");
