import { test, expect } from "@playwright/test";

const API = "http://localhost:3000/api";

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

test("E2018 game 21 preserves its box score while event and shot data remain unavailable", async ({ page }) => {
  await page.goto("/2018/games/21");
  await page.getByRole("tab", { name: "Box score", exact: true }).click();
  await expect(page.locator("main table").first()).toBeVisible();
  await page.getByRole("tab", { name: "Play-by-play", exact: true }).click();
  await expect(page.locator("main")).toContainText("Play-by-play isn't available for this game yet.");
  await page.getByRole("tab", { name: "Shooting", exact: true }).click();
  await expect(page.locator("main")).toContainText(/isn't available|not available|not loaded|no shot/i);
});
