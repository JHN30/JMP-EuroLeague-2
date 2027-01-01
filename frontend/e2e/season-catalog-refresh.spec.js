import { test, expect } from "@playwright/test";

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
