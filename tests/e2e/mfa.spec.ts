import { expect, test } from "@playwright/test";
import { totpCode } from "../../src/lib/totp";

const ADMIN = { email: "mfa-admin@example.test", password: "Mfa-Test-Admin-2026!" };
const step = () => Math.floor(Date.now() / 30_000);
const code = (secret: string) => totpCode(secret, step());
/** Codes are single-use per 30 s step; wait for the next step before needing a fresh one. */
async function freshCode(secret: string, after: number) {
  while (step() <= after) await new Promise((r) => setTimeout(r, 500));
  return code(secret);
}

test("owner two-step verification: enrol, then sign-in requires a valid code", async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  test.skip(isMobile, "Runs once.");
  test.skip(!!process.env.E2E_BASE_URL, "Needs its test admin created in the local database.");
  const signIn = async () => {
    await page.goto("/login");
    await page.fill("#email", ADMIN.email);
    await page.fill("#password", ADMIN.password);
    await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click('button:has-text("Sign in")')]);
  };
  await signIn();
  await page.goto("/mfa/setup");
  const keyText = await page.getByText(/Manual key:/).textContent();
  const secret = keyText!.replace("Manual key:", "").trim();
  await page.fill('input[name="code"]', "000000");
  await page.click('button:has-text("Turn on two-step verification")');
  await expect(page.getByText(/didn't match/)).toBeVisible();
  const enrolStep = step();
  await page.fill('input[name="code"]', code(secret));
  await Promise.all([page.waitForURL(/\/admin/), page.click('button:has-text("Turn on two-step verification")')]);

  // New sign-in: password alone is not enough to reach the dashboard.
  await page.context().clearCookies();
  await signIn();
  await expect(page).toHaveURL(/\/mfa/);
  await page.goto("/admin");
  await expect(page).not.toHaveURL(/\/admin$/);
  await page.goto("/mfa");
  await page.fill('input[name="code"]', "123456" === code(secret) ? "654321" : "123456");
  await page.click('button:has-text("Verify")');
  await expect(page).toHaveURL(/\/mfa/);
  const used = await freshCode(secret, enrolStep + 1); // +1: enrolment may have matched the next step within the ±1 window
  await page.fill('input[name="code"]', used);
  await Promise.all([page.waitForURL(/\/admin/), page.click('button:has-text("Verify")')]);
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  // Replay: the same code cannot be used for a second sign-in.
  await page.context().clearCookies();
  await signIn();
  await page.fill('input[name="code"]', used);
  await page.click('button:has-text("Verify")');
  await expect(page.getByText(/didn't work/)).toBeVisible();
  await expect(page).toHaveURL(/\/mfa/);
});
