import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

// The finished season has the longest race (the whole regular season).
const FINISHED = "2025";

async function openRace(page, season) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const live = await seasonSlug(page);
  await page.goto(`/${season ?? live}/standings`);
  await expect(page.locator("main table tbody tr").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Race" }).click();
  await expect(page.getByRole("slider", { name: "Round shown in the race" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("main svg[role=img]").first()).toBeVisible({ timeout: 30_000 });
}

// iOS passes its Reduce Motion setting to Safari; the race must still be playable there, only without gliding.
test("with Reduce Motion on, a phone still shows Play and plays the race", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openRace(page, FINISHED);
  await page.setViewportSize({ width: 390, height: HEIGHT });
  const slider = page.getByRole("slider", { name: "Round shown in the race" });
  const button = page.getByRole("button", { name: /^(Play|Replay) season$/ });
  await expect(button).toBeVisible();

  await button.click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  // Replay goes back to the season start, then steps one round a second.
  await expect.poll(async () => Number(await slider.inputValue()), { timeout: 5_000 }).toBeGreaterThanOrEqual(2);
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(button).toHaveText("Play season");
});

test("the accessible round history stays inside the viewport", async ({ page }) => {
  await openRace(page);
  const history = page.getByRole("table", { name: "Position after each round" });
  await expect(history.getByRole("columnheader", { name: "Round", exact: true })).toHaveCount(1);
  await expect(history.getByRole("rowheader").first()).toHaveText(/Round/);
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: HEIGHT });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
