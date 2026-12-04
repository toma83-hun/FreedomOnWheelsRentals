import { expect, test } from "@playwright/test";

const SLUG = "2020-fleetwood-fortis-33hb";

test("offline: public pages fall back to cache, availability is never shown from cache, private pages are not cached", async ({ page, context }) => {
  await page.goto(`/rvs/${SLUG}`);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  // Second visit lets the now-controlling worker store the page.
  await page.reload();
  await expect(page.getByText(/Live availability/)).toBeVisible();
  await page.goto("/account").catch(() => {}); // private page (redirects to login when signed out)

  await context.setOffline(true);

  // Cached public page still opens…
  await page.goto(`/rvs/${SLUG}`);
  await expect(page.locator("h1")).toContainText("Fortis");
  // …but availability is not presented as current: the widget reports it cannot check.
  await expect(page.getByText(/Live availability · checked/)).toHaveCount(0);
  await expect(page.getByText(/You're offline. Availability can't be confirmed|Couldn't load live availability/)).toBeVisible();

  // Private areas are never served from cache: the offline page appears instead.
  await page.goto("/admin");
  await expect(page.getByText(/offline/i).first()).toBeVisible();
  await expect(page.locator("text=Owner")).toHaveCount(0);

  const cachedUrls = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
    return out;
  });
  expect(cachedUrls.some((u) => /^\/(admin|account|api|book|pay|login)/.test(u))).toBe(false);
  await context.setOffline(false);
});
