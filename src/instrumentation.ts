/** Startup safety checks. A live site with a missing, localhost or non-https APP_URL would publish wrong canonical
 * URLs, social previews, sitemap entries and email links, so it refuses to start instead. */
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.SITE_MODE !== "live") return;
  const problems: string[] = [];
  const url = process.env.APP_URL ?? "";
  let parsed: URL | null = null;
  try { parsed = new URL(url); } catch { /* reported below */ }
  if (!parsed) problems.push("APP_URL is missing or not a valid URL");
  else {
    if (parsed.protocol !== "https:") problems.push("APP_URL must use https://");
    if (/^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.)|\.trycloudflare\.com$|\.local$/i.test(parsed.hostname)) problems.push(`APP_URL host "${parsed.hostname}" is not a permanent public domain`);
  }
  if (process.env.PREVIEW_ACCESS_PASSWORD) problems.push("PREVIEW_ACCESS_PASSWORD is a preview-only setting");
  if (process.env.ALLOW_HTTP_PREVIEW === "yes") problems.push("ALLOW_HTTP_PREVIEW is a preview-only setting");
  if (problems.length) {
    console.error(`[startup] Refusing to start the LIVE site:\n - ${problems.join("\n - ")}`);
    process.exit(1);
  }
}
