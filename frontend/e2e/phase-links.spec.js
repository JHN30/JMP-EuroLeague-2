import { expect, test } from "@playwright/test";

test("unknown phase links keep the comparison and explain the corrected selection", async ({ page }) => {
  await page.goto("/2025/compare?teamA=OLY&teamB=PAN&phase=XYZ&tab=statistics");
  await expect(page).toHaveURL("/2025/compare?teamA=OLY&teamB=PAN&phase=RS&tab=statistics");
  const notice = page.getByText(/Phase XYZ is unavailable this season. Showing Regular Season instead/i);
  await expect(notice).toBeVisible();
  const phase = page.getByLabel("Comparison phase");
  await expect(phase).toHaveValue("RS");
  await phase.selectOption("FF");
  await expect(notice).toHaveCount(0);
  await phase.selectOption("RS");
  await expect(notice).toHaveCount(0);
});
