import { expect, test } from "@playwright/test";

for (const profile of ["Team", "Player"]) {
  test(`${profile} profile remembers Advanced scope on reload and Back`, async ({ page }) => {
    let path = "/2025/teams/OLY";
    if (profile === "Player") {
      await page.goto("/2025/games/406");
      path = await page.locator('main a[href*="/players/"]').first().getAttribute("href");
    }
    await page.goto(path.split("?")[0] + "?phase=RS");
    await page.getByRole("tab", { name: "Advanced", exact: true }).click();
    const scopes = page.getByRole("tablist", { name: "Advanced stats scope" });
    const all = scopes.getByRole("tab", { name: "All games" });
    await all.click();
    await expect(page).toHaveURL(/phase=RS&tab=advanced&scope=all/);
    await page.reload();
    await expect(all).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Overview", exact: true }).click();
    await expect(page).toHaveURL(/\?phase=RS$/);
    await page.goBack();
    await expect(all).toHaveAttribute("aria-selected", "true");
  });
}

test("team panels use both selected labels when phase and section share a panel", async ({ page }) => {
  await page.goto("/2025/teams/OLY?phase=RS");
  await expect(page.locator("#team-panel")).toHaveAccessibleName(/Overview Regular Season/i);
  await page.getByRole("tab", { name: "Roster", exact: true }).click();
  await expect(page.locator("#team-panel")).toHaveAccessibleName("Roster");
});

test("team results restore the filter, expanded list, focus and scroll on Back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(/https:\/\/media-cdn\./, route => route.abort());
  await page.goto("/2026/teams/PAR");
  await expect(page.getByText("PAR", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Games", exact: true }).click();
  await page.getByRole("group", { name: "Schedule" }).getByRole("button", { name: /^Results / }).click();
  const results = page.locator("section", { has: page.getByRole("heading", { name: /^Results/ }) });
  await results.getByRole("button", { name: /^Wins / }).click();
  await results.getByRole("button", { name: /Show all/ }).click();
  const result = results.getByRole("link").nth(8);
  await result.focus();
  await expect(result).toBeInViewport();
  const scroll = await page.evaluate(() => window.scrollY);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/games\//);
  await page.goBack();
  await expect(results.getByRole("button", { name: /^Wins / })).toHaveAttribute("aria-pressed", "true");
  await expect(results.getByRole("button", { name: "Show fewer" })).toBeVisible();
  await expect(result).toBeFocused();
  await expect(result).toBeInViewport();
  await expect.poll(async () => Math.abs(await page.evaluate(() => window.scrollY) - scroll)).toBeLessThan(5);
});

test("the team roster loads only when selected", async ({ page }) => {
  const roster = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.endsWith("/teams/PAR/roster")) roster.push(request.url());
  });
  await page.goto("/2026/teams/PAR");
  await expect(page.getByRole("group", { name: "Team leaders" })).toBeVisible();
  expect(roster).toHaveLength(0);
  await page.getByRole("tab", { name: "Roster", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: /^Guards / })).toBeVisible();
  expect(roster).toHaveLength(1);
});
