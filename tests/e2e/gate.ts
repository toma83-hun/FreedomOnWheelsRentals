import { request, type Browser } from "@playwright/test";
import { mkdirSync } from "node:fs";

export const GATE_STATE = "test-results/gate-state.json";

/** Remote preview with a password gate: log in once and save the cookie for every browser context. */
export async function passPreviewGate() {
  const pw = process.env.E2E_PREVIEW_PASSWORD;
  if (!pw) return;
  const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined;
  const ctx = await request.newContext({ baseURL: base, proxy });
  const r = await ctx.post("/preview-access", { form: { password: pw, next: "/" }, maxRedirects: 0 });
  if (r.status() !== 303 || !(r.headers()["set-cookie"] ?? "").includes("fow_preview_gate=")) {
    throw new Error(`Preview gate login failed: HTTP ${r.status()}`);
  }
  mkdirSync("test-results", { recursive: true });
  await ctx.storageState({ path: GATE_STATE });
  await ctx.dispose();
}

/** A new browser context that keeps the preview-gate cookie (when testing a gated preview). */
export function newContext(browser: Browser) {
  const proxy = process.env.E2E_BASE_URL && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined;
  return browser.newContext({ ...(process.env.E2E_PREVIEW_PASSWORD ? { storageState: GATE_STATE } : {}), proxy });
}
