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
