/* Password page for the temporary remote preview (see src/lib/preview-gate.ts). Self-contained HTML: no other
 * asset is reachable before the password is entered. */
import { GATE_COOKIE, GATE_MAX_AGE, checkGatePassword, gatePassword, gateToken, publicOrigin, safeNext } from "@/lib/preview-gate";
import { rateLimit } from "@/lib/ratelimit";
import { resolveClientIp } from "@/lib/client-ip";

export const dynamic = "force-dynamic";

const HEADERS = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(next: string, error = "") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Private preview</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#faf7f2;font:16px/1.5 system-ui,sans-serif;color:#1f3a2e}
form{background:#fff;padding:2rem;border-radius:1rem;box-shadow:0 4px 24px #0001;width:min(22rem,90vw)}h1{font-size:1.3rem;margin:0 0 .25rem}
p{margin:.25rem 0 1rem;color:#555}label{display:block;font-weight:600;margin-bottom:.25rem}input{width:100%;box-sizing:border-box;padding:.7rem;border:1px solid #ccc;border-radius:.5rem;font-size:1rem}
button{margin-top:1rem;width:100%;padding:.75rem;border:0;border-radius:2rem;background:#b5561f;color:#fff;font-size:1rem;font-weight:600;cursor:pointer}.e{color:#b00020;font-weight:600}</style></head>
<body><form method="post" action="/preview-access"><h1>FreedomOnWheels: private preview</h1><p>Test site for review only. Enter the preview password.</p>
${error ? `<p class="e" role="alert">${esc(error)}</p>` : ""}<input type="hidden" name="next" value="${esc(next)}">
<label for="password">Preview password</label><input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
<button type="submit">Enter preview</button></form></body></html>`;
}

export async function GET(req: Request) {
  if (!gatePassword()) return new Response(null, { status: 303, headers: { Location: `${publicOrigin(req.headers, new URL(req.url))}/` } });
  return new Response(page(safeNext(new URL(req.url).searchParams.get("next"))), { headers: HEADERS });
}

export async function POST(req: Request) {
  const password = gatePassword();
  const origin = publicOrigin(req.headers, new URL(req.url));
  if (!password) return new Response(null, { status: 303, headers: { Location: `${origin}/` } });
  const form = await req.formData();
  const next = safeNext(String(form.get("next") ?? "/"));
  const ip = resolveClientIp(req.headers);
  const rl = await rateLimit(`preview-gate:${ip}`, 10, 600);
  if (!rl.ok) return new Response(page(next, "Too many attempts. Please wait 10 minutes."), { status: 429, headers: HEADERS });
  if (!checkGatePassword(String(form.get("password") ?? ""))) {
    await new Promise((r) => setTimeout(r, 400));
    return new Response(page(next, "That password is not correct."), { status: 401, headers: HEADERS });
  }
  const https = origin.startsWith("https://");
  const cookie = `${GATE_COOKIE}=${gateToken(password)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${GATE_MAX_AGE}${https ? "; Secure" : ""}`;
  return new Response(null, { status: 303, headers: { Location: `${origin}${next}`, "Set-Cookie": cookie, "Cache-Control": "no-store" } });
}
