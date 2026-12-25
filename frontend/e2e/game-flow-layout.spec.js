import { test, expect } from "@playwright/test";

test("an archive game with no play-by-play (2000-01, game 8) shows Game flow as unavailable", async ({ page }) => {
  await page.goto("/2000/games/8");
  await page.getByRole("tab", { name: "Game flow", exact: true }).click();
  await expect(page.getByText(/Lead changes, runs and the score flow aren't available/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Lead changes", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("img", { name: /Running score margin/ })).toHaveCount(0);
  await expect(page.getByText("Never led")).toHaveCount(0);
  await expect(page.getByRole("table").first()).toBeVisible();
});
