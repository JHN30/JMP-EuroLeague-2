import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

test.use({ viewport: { width: 390, height: HEIGHT } });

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
