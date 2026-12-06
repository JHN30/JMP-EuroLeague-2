import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

const gameRows = (page) => page.locator('main button[aria-label^="Compare "]');

test("a finished season has no games panel, and a failing games list says so", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  await page.setViewportSize({ width: 320, height: HEIGHT });

  await page.route(/\/api\/seasons\/[^/]+\/games\?/, (route) => route.fulfill({ json: { games: [], pagination: { limit: 1, offset: 0, total: 0, hasMore: false } } }));
  await page.goto(`/${slug}/compare`);
  await expect(page.getByRole("heading", { name: "Compare any two teams" })).toBeVisible({ timeout: 30_000 });
  await expect(gameRows(page)).toHaveCount(0);

  await page.unroute(/\/api\/seasons\/[^/]+\/games\?/);
  await page.route(/\/api\/seasons\/[^/]+\/games\?/, (route) => route.fulfill({ status: 500, json: {} }));
  await page.reload();
  await expect(page.getByText("Could not load games.")).toBeVisible({ timeout: 30_000 });
  // The page-wide guard: nothing makes the page scroll sideways at 320px.
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
