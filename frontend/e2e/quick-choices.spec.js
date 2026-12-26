import { test, expect } from "@playwright/test";

// Two choices made back to back keep each other. With the CPU 4x slower (about a mid-range phone) React re-renders well after the address
// changes, which is when a second choice used to be built from the old address and undo the first. Reads the local database.

async function slowPage(page, path, ready) {
  test.slow();
  await page.goto(path);
  await ready.waitFor({ timeout: 60_000 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

test("Fixtures: a round, then a group", async ({ page }) => {
  await slowPage(page, "/2014/games?phase=RS", page.getByLabel("Group", { exact: true }));
  const group = await page.getByLabel("Group", { exact: true }).locator("option").nth(1).getAttribute("value");
  await page.getByRole("combobox", { name: "Round", exact: true }).selectOption("3");
  await page.getByLabel("Group", { exact: true }).selectOption(group);
  await expect(page).toHaveURL(/[?&]group=/);
  await expect(page).toHaveURL(/[?&]round=3(&|$)/);
});

test("Fixtures: Next round twice moves two rounds", async ({ page }) => {
  await slowPage(page, "/2025/games?phase=RS&round=10", page.getByRole("button", { name: "Next round" }));
  // Both clicks in one go, before the page can re-render between them (Playwright's own clicks wait for the button's tap animation).
  await page.getByRole("button", { name: "Next round" }).evaluate((button) => {
    button.click();
    button.click();
  });
  await expect(page).toHaveURL(/[?&]round=12(&|$)/);
});
