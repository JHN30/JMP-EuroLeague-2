import { expect, test } from "@playwright/test";
import { textContrast } from "./support/contrast";

test("inactive tabs maintain contrast and the active underline stays visible", async ({ page }) => {
  await page.goto("/2025/standings");
  const current = page.getByRole("tab", { name: "Regular Season", exact: true });
  const other = page.getByRole("tab", { name: "Playoffs", exact: true });
  await expect(other).toBeVisible();
  await page.addStyleTag({ content: "*, *::after { transition: none !important; }" });
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    for (const theme of ["light-euroleague", "dark-euroleague"]) {
      await page.evaluate(name => { document.documentElement.dataset.theme = name; }, theme);
      await expect(other).toHaveCSS("opacity", "1");
      expect(await other.evaluate(textContrast), theme).toBeGreaterThanOrEqual(4.5);
      const line = await current.evaluate(el => {
        const style = getComputedStyle(el, "::after");
        return [style.height, new DOMMatrix(style.transform).a];
      });
      expect(line).toEqual(["2px", 1]);
    }
  }
});
