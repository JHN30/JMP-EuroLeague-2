import { test, expect } from "@playwright/test";
import { mockLayoutImages } from "./support/layout";

const API = "http://localhost:3000/api";
const NOTE = "Competition context";
const GAP = /The qualifying games are not loaded, so no qualifying results are shown/;

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

test.describe("pages", () => {
  test.beforeEach(async ({ page }) => {
    await mockLayoutImages(page);
  });
  const note = (page) => page.getByRole("complementary", { name: NOTE }).filter({ hasText: GAP });

  test("the regular season Standings, Games and Race show it", async ({ page }) => {
    for (const path of ["/2001/standings?phase=RS", "/2010/games?phase=RS"]) {
      await page.goto(path);
      await expect(note(page), path).toBeVisible({ timeout: 30_000 });
      await expect(note(page)).toHaveCount(1);
    }
    await page.goto("/2011/standings?phase=RS");
    await expect(note(page)).toHaveCount(1, { timeout: 30_000 });
    await page.getByRole("tab", { name: "Race" }).click();
    await expect(page.getByRole("tab", { name: "Race", selected: true })).toBeVisible();
    await expect(note(page)).toHaveCount(1, { timeout: 30_000 });
  });
});
