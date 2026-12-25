import { test, expect } from "@playwright/test";

test("Overview and Games share the player game log", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/seasons/2025/players/003733/games*", route => {
    calls += 1;
    return route.fulfill({ json: { games: [], pagination: { total: 0, hasMore: false } } });
  });
  await page.goto("/2025/players/003733");
  await expect.poll(() => calls).toBe(1);
  await page.getByRole("tab", { name: "Games", exact: true }).click();
  await expect(page.getByText("No game log available yet.")).toBeVisible();
  expect(calls).toBe(1);
});

test("a comparison with too few games explains why trends are unavailable", async ({ page }) => {
  await page.route("**/api/seasons/2025/teams/*/games*", route =>
    route.fulfill({ json: { games: [], pagination: { total: 0, hasMore: false } } }));
  await page.goto("/2025/compare?phase=RS&teamA=OLY&teamB=PAN");
  await page.getByRole("tab", { name: "Trends", exact: true }).click();
  await expect(page.getByText("Not enough games played in this phase to show a trend yet.")).toBeVisible();
});
