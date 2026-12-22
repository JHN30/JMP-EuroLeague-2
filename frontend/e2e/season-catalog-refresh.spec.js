import { test, expect } from "@playwright/test";

// The season catalog, and nothing under it (`/api/seasons/2025/...`).
const CATALOG = /\/api\/seasons(?:\?.*)?$/;

// React Query retries a failed fetch three times, 1, 2 and 4 seconds apart; the installed clock jumps those waits.
async function waitForFailures(page, failures, count) {
  await expect.poll(async () => {
    await page.clock.fastForward(1000);
    return failures();
  }, { timeout: 15_000 }).toBeGreaterThanOrEqual(count);
}

// Runs the page's clock on for ten seconds, letting the page render what the last failed reply leaves and any further
// retries finish.
async function settle(page) {
  for (let second = 0; second < 10; second += 1) {
    await page.clock.fastForward(1000);
    await page.waitForTimeout(100);
  }
}

test("keeps an open season page usable when the catalog refresh fails", async ({ page }) => {
  await page.clock.install();
  await page.goto("/2025/teams");
  await expect(page.getByRole("heading", { name: "Teams" })).toBeVisible();
  await expect(page.locator('a[href*="/teams/"]').first()).toBeVisible({ timeout: 15_000 });

  let failed = 0;
  await page.route(CATALOG, (route) => {
    failed += 1;
    return route.fulfill({ status: 503, json: { error: "Unavailable" } });
  });

  // Past the five-minute stale time, then back to the tab (React Query listens on window), it refetches the catalog and retries it.
  await page.clock.fastForward("06:00");
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await waitForFailures(page, () => failed, 4);
  await settle(page);

  await expect(page.getByText("Could not load seasons")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Teams" })).toBeVisible();

  const selector = page.getByLabel("Selected season").first();
  await selector.selectOption("2024");
  await expect(page).toHaveURL(/\/2024\/teams$/);
  await expect(page.getByRole("heading", { name: "Teams" })).toBeVisible();

  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Players", exact: true }).click();
  await expect(page).toHaveURL(/\/2024\/players$/);
  await expect(page.getByRole("heading", { name: "Players" })).toBeVisible();
});

test("an unavailable season never reuses the game number in another year", async ({ page }) => {
  const gameRequests = [];
  page.on("request", (request) => {
    if (/\/api\/seasons\/[^/]+\/games\/1\b/.test(request.url())) gameRequests.push(request.url());
  });
  const address = "/1999/games/1?tab=shooting#shots";
  await page.goto(address);
  const heading = page.getByRole("heading", { name: "1999-00 is unavailable" });
  await expect(heading).toBeVisible();
  await page.reload();
  await expect(heading).toBeVisible();
  await expect(page).toHaveURL(address);
  await page.getByLabel("Season archive").selectOption("2005");
  await expect(page).toHaveURL("/2005/home");
  await page.goBack();
  await expect(heading).toBeVisible();
  await page.getByRole("link", { name: "Current season Home" }).click();
  await expect(page).toHaveURL(/\/\d{4}\/home$/);
  expect(gameRequests).toEqual([]);
});
