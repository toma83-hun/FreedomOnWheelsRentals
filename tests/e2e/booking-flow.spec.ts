import { expect, test, type Page } from "@playwright/test";
import { writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newContext } from "./gate";

const GUEST = { email: "guest@example.test", password: "Preview-Guest-2026!" };
const OWNER = { email: "owner@example.test", password: "Preview-Owner-2026!" };
const SLUG = "2020-fleetwood-fortis-33hb";

async function login(page: Page, who: { email: string; password: string }) {
  await page.goto("/login");
  await page.fill("#email", who.email);
  await page.fill("#password", who.password);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click('button:has-text("Sign in")')]);
}

function isoDaysFromNow(n: number) {
  const d = new Date(Date.now() + n * 86400_000);
  return d.toISOString().slice(0, 10);
}

// A tiny valid PNG and a file that pretends to be one.
function fixtures() {
  const dir = join(tmpdir(), "fow-e2e"); mkdirSync(dir, { recursive: true });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  writeFileSync(join(dir, "license.png"), png);
  writeFileSync(join(dir, "fake.png"), "<html>not an image</html>");
  return { good: join(dir, "license.png"), bad: join(dir, "fake.png") };
}

test.describe("access control", () => {
  test("anonymous users are sent to login for account and admin", async ({ page }) => {
    await page.goto("/admin"); await expect(page).toHaveURL(/\/login/);
    await page.goto("/account"); await expect(page).toHaveURL(/\/login/);
    expect((await page.request.get("/api/admin/export?type=bookings", { maxRedirects: 0 })).status()).not.toBe(200);
    expect((await page.request.get("/api/cron/expire")).status()).toBe(401);
  });
  test("customers cannot open the admin dashboard", async ({ page }) => {
    await login(page, GUEST);
    await page.goto("/admin");
    await expect(page).not.toHaveURL(/\/admin/);
  });
  test("preview site is not indexable", async ({ page }) => {
    expect(await (await page.request.get("/robots.txt")).text()).toContain("Disallow: /");
    await page.goto("/");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });
});

test("request → approve → pay (simulated) → upload → sign → refund", async ({ browser, isMobile }) => {
  test.skip(isMobile, "Full flow runs once (desktop); mobile project covers layout via other tests.");
  const files = fixtures();
  const guest = await (await newContext(browser)).newPage();
  await login(guest, GUEST);
  // Earlier runs leave bookings behind in the dev database, so try a few random date ranges.
  let start = "";
  for (let attempt = 0; attempt < 8; attempt++) {
    const offset = 30 + Math.floor(Math.random() * 300);
    start = isoDaysFromNow(offset);
    const end = isoDaysFromNow(offset + 3);
    await guest.goto(`/book/${SLUG}?start=${start}&end=${end}`);
    if (!(await guest.getByText("No payment now").isVisible())) continue;
    await guest.check("input[name=policies]");
    await guest.click('button:has-text("Send reservation request")');
    try { await guest.waitForURL(/\/account\/bookings\/.+requested=1/, { timeout: 8000 }); break; } catch { /* dates taken — retry */ }
  }
  await expect(guest).toHaveURL(/requested=1/);
  const bookingId = new URL(guest.url()).pathname.split("/").pop()!;
  await expect(guest.getByText("Awaiting approval").first()).toBeVisible();

  // The held dates are no longer offered publicly.
  const avail = await (await guest.request.get(`/api/availability?vehicle=${SLUG}&from=${start}&to=${isoDaysFromNow(400)}`)).json();
  expect(JSON.stringify(avail)).toContain(start);

  // Another customer cannot see this booking.
  const other = await (await newContext(browser)).newPage();
  await other.goto("/register");
  await other.fill("#name", "Second Tester"); await other.fill("#email", `tester+${Date.now()}@example.test`); await other.fill("#password", "Another-Test-Pass-1");
  await other.check("input[name=terms]");
  await Promise.all([other.waitForURL((u) => !u.pathname.startsWith("/register")), other.click('button:has-text("Create account")')]);
  const resp = await other.goto(`/account/bookings/${bookingId}`);
  expect(resp?.status()).toBe(404);

  // Owner approves.
  const owner = await (await newContext(browser)).newPage();
  await login(owner, OWNER);
  await owner.goto(`/admin/bookings/${bookingId}`);
  await owner.click('button:has-text("Approve request")');
  await expect(owner.getByText("Approved · awaiting payment").first()).toBeVisible();

  // Guest pays the reservation payment through the simulated checkout.
  await guest.goto(`/account/bookings/${bookingId}`);
  await Promise.all([guest.waitForURL(/\/pay\/simulated\//), guest.getByRole("button", { name: /^Pay .* securely$/ }).click()]);
  await expect(guest.getByText("SIMULATED TEST CHECKOUT")).toBeVisible();
  await guest.click('button:has-text("Simulate successful payment")');
  await guest.waitForURL(/paid=1/);
  await expect(guest.getByText("Confirmed").first()).toBeVisible();

  // Uploads: content is sniffed, a fake image is rejected.
  await guest.setInputFiles("input[type=file]", files.bad);
  await guest.click('button:has-text("Upload")');
  await expect(guest.getByRole("alert")).toBeVisible();
  await guest.goto(`/account/bookings/${bookingId}`);
  await guest.setInputFiles("input[type=file]", files.good);
  await guest.click('button:has-text("Upload")');
  await expect(guest.getByText("Uploaded securely.")).toBeVisible();

  // Sign the agreement with a drawn signature.
  await guest.goto(`/account/bookings/${bookingId}`);
  await Promise.all([guest.waitForURL(/\/account\/agreements\//), guest.click('button:has-text("Review & sign")')]);
  const pad = guest.locator("canvas"); await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await guest.mouse.move(box.x + 20, box.y + 40); await guest.mouse.down();
  await guest.mouse.move(box.x + 140, box.y + 20, { steps: 10 }); await guest.mouse.move(box.x + 220, box.y + 70, { steps: 10 }); await guest.mouse.up();
  await guest.check("input[name=consent]");
  await guest.click('button:has-text("Sign agreement")');
  await guest.waitForURL(/signed=1/);
  const pdfHref = await guest.locator('a[href*="/pdf"]').first().getAttribute("href");
  const pdf = await guest.request.get(pdfHref!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");

  // The private document is only available to authorised users.
  await owner.goto(`/admin/bookings/${bookingId}`);
  const fileHref = await owner.locator('a[href^="/api/files/"]').first().getAttribute("href");
  expect((await other.request.get(fileHref!)).status()).toBeGreaterThanOrEqual(401);
  const f = await owner.request.get(fileHref!);
  expect(f.status()).toBe(200);
  expect(f.headers()["cache-control"]).toContain("no-store");

  // Owner issues a partial refund.
  await owner.click('summary:has-text("Refund")');
  await owner.locator('input[aria-label="Refund amount"]').first().fill("25");
  await owner.locator('button:has-text("Refund")').first().click();
  await expect(owner.getByText("Refunded $25.00").first()).toBeVisible();
});

test("booking widget sends quote and request funnel events", async ({ page }) => {
  // Playwright can't read sendBeacon bodies, so record the event names the page sends.
  await page.addInitScript(() => {
    const w = window as unknown as { __events: string[] };
    w.__events = [];
    const orig = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url, data) => {
      if (data instanceof Blob) data.text().then((s) => w.__events.push(JSON.parse(s).name)).catch(() => {});
      return orig(url, data);
    };
  });
  const events = () => page.evaluate(() => (window as unknown as { __events: string[] }).__events);
  await page.goto(`/rvs/${SLUG}`);
  const cal = page.getByRole("group", { name: "Choose pickup and return dates" });
  // Four months ahead keeps clear of the bookings other tests create near today.
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next month" }).click();
  const days = cal.locator("button:not([disabled])");
  await expect(days.first()).toBeVisible();
  await days.nth(2).click();
  await days.nth(5).click();
  await expect(page.getByText("Itemized quote")).toBeVisible();
  await expect.poll(events).toContain("quote_started");
  // Changing nothing about the dates must not send a second quote event.
  expect((await events()).filter((n) => n === "quote_started")).toHaveLength(1);
  await page.getByRole("link", { name: "Request to book" }).click();
  await expect(page).toHaveURL(/\/(book|login)/);
});

test("public pages render without console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  for (const path of ["/", "/rvs", `/rvs/${SLUG}`, "/how-it-works", "/faq", "/about", "/contact", "/rv-rentals-san-diego", "/guides", "/install"]) {
    const r = await page.goto(path);
    expect(r?.status(), path).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});
