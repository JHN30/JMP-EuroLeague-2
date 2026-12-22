import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

test.use({ viewport: { width: 390, height: HEIGHT } });

test("the phone header keeps the active season visible while reading standings and comparisons", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const header = page.locator(".app-nav");
  for (const path of ["standings", "compare?teamA=OLY&teamB=PAN"]) {
    await page.goto(`/2025/${path}`);
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeAttached();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(header.getByText("Season 2025-26", { exact: true })).toBeInViewport();
  }
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("combobox", { name: "Selected season" }).selectOption("2024");
  await expect(header.getByText("Season 2024-25", { exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
});

test("the phone menu opens, navigates to a page and closes", async ({ page }) => {
  await seasonSlug(page);
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");

  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Teams", exact: true }).click();
  await expect(page).toHaveURL(/\/teams$/);
  await expect(page.getByTestId("page-name")).toHaveText("Teams");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});

test("Tab leaves the phone menu in both directions and Escape restores the trigger", async ({ page }) => {
  await page.goto("/2025/teams");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  const first = page.locator("#site-menu a").first();
  const theme = page.getByRole("button", { name: /^Switch to/ });
  await expect(page.locator('main a[href*="/teams/"]').first()).toBeVisible();
  await menu.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("main :focus")).toBeInViewport();

  await menu.focus();
  await page.keyboard.press("Enter");
  await theme.focus();
  await page.keyboard.press("Space");
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("main :focus")).toBeInViewport();
  await expect(page.locator("#site-menu")).toHaveCount(0);

  await menu.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("header a:focus")).toBeInViewport();
});
