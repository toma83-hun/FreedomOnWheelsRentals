// Runs the REAL deploy/cloudflare/worker.mjs in Node as the public front on :8787 (stand-in for Cloudflare's edge).
// Emulation detail: Cloudflare sets cf-connecting-ip from the TCP peer; here the test client may supply it via
// x-test-visitor-ip (so the E2E suite's per-test visitor IPs still exist), otherwise the socket address is used.
import { createServer } from "node:http";
import { Readable } from "node:stream";
import worker from "../../deploy/cloudflare/worker.mjs";

const env = { ORIGIN: process.env.ORIGIN, PROXY_SHARED_SECRET: process.env.PROXY_SHARED_SECRET };
createServer(async (req, res) => {
  try {
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && k !== "x-test-visitor-ip") headers.set(k, Array.isArray(v) ? v.join(", ") : v);
    headers.set("cf-connecting-ip", req.headers["x-test-visitor-ip"] || req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.socket.remoteAddress.replace(/^::ffff:/, ""));
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const r = await worker.fetch(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers, body: hasBody ? Readable.toWeb(req) : undefined, duplex: "half" }), env);
    const out = {};
    r.headers.forEach((v, k) => { if (k !== "set-cookie" && k !== "content-encoding" && k !== "content-length" && k !== "transfer-encoding") out[k] = v; });
    const cookies = r.headers.getSetCookie();
    if (cookies.length) out["set-cookie"] = cookies;
    res.writeHead(r.status, out);
    if (r.body) for await (const chunk of r.body) res.write(chunk);
    res.end();
  } catch (e) { console.error("front error", e); if (!res.headersSent) res.writeHead(502); res.end("front error"); }
}).listen(8787, "127.0.0.1", () => console.log("front (worker.mjs) on 8787 ->", env.ORIGIN));
