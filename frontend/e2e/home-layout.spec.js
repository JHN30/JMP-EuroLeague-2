import { test, expect } from "@playwright/test";
import { HEIGHT } from "./support/layout";

test("Home shortcuts focus each section below the sticky header on phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/2026/home");
  const shortcuts = page.getByRole("navigation", { name: "Home shortcuts" });
  await expect(page.locator(".match-card").first()).toBeVisible();
  for (const name of ["Latest scores", "Standings"]) {
    const link = shortcuts.getByRole("link", { name });
    await link.focus();
    await link.press("Enter");
    const target = page.locator(await link.getAttribute("href"));
    await expect(target).toBeFocused();
    await expect.poll(async () => (await target.boundingBox()).y).toBeGreaterThanOrEqual(await page.locator(".app-nav").evaluate(el => el.offsetHeight));
    await expect(target).toBeInViewport();
  }
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await expect(shortcuts).toBeHidden();
});

// An older season has no player photos: a leaders card shows a silhouette in the photo's place, so it keeps its shape.
test("2004: a leaders card without a photo shows a silhouette in its place", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto("/2004/home");
  const row = page.getByRole("group", { name: "Hot right now" }).first();
  await expect(row.getByRole("link")).toHaveCount(4, { timeout: 30_000 });
  // Every card has a photo or the silhouette, never neither.
  await expect(row.locator("img.kpi-chip-image, [data-testid=leader-photo-placeholder]")).toHaveCount(4);
  await expect(row.locator("[data-testid=leader-photo-placeholder]").first()).toBeVisible();
});
