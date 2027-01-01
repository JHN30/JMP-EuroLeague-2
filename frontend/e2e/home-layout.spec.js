import { test, expect } from "@playwright/test";
import { serveHome } from "./support/home";

test("Scores render before standings history and team stats retry independently", async ({ page }) => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route("**/standings/race*", async route => {
    await pending;
    await route.continue();
  });
  // Without its section, the team stats make their own request.
  await serveHome(page, home => { home.teamStats = null; });
  const stats = "**/team-stats?*";
  await page.route(stats, route => route.fulfill({ status: 503, json: {} }));
  await page.goto("/2026/home", { waitUntil: "domcontentloaded" });
  const results = page.locator("#latest-scores-list");
  try {
    await expect(results.locator(".result-row").first()).toBeVisible();
    await expect(results.locator(".result-date").first()).toBeVisible();
    await expect(results.locator(".record")).toHaveCount(0);
  } finally {
    release();
  }
  const teams = page.getByTestId("home-kpi-strip");
  await expect(teams).toContainText("5 points or fewer");
  await expect(teams.getByRole("alert")).toContainText("Could not load scoring averages", { timeout: 15000 });
  await page.unroute(stats);
  await teams.getByRole("button", { name: "Retry" }).click();
  await expect(teams.locator(".team-highlight")).toHaveCount(4);
  await expect(teams).toContainText("League avg");
});

test("Latest scores and form link to the corresponding results and player form", async ({ page }) => {
  await page.goto("/2026/home");
  await expect(page.getByRole("link", { name: "All results" })).toHaveAttribute("href", /\/2026\/games\?phase=RS&round=\d+/);
  const table = page.getByRole("table", { name: "Hot right now" });
  await expect(table.locator("tbody tr")).toHaveCount(4);
  for (const row of await table.locator("tbody tr").all()) {
    const [last, season, change] = (await row.locator("td").allTextContents()).map(Number);
    expect(change).toBeCloseTo(last - season, 1);
  }
  await page.getByRole("link", { name: "All form leaders" }).click();
  await expect(page.locator("#player-form")).toBeFocused({ timeout: 15000 });
  await expect(page.getByRole("region", { name: "Player form" })).toBeInViewport();
});
