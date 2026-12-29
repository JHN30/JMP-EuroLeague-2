import { test, expect } from "@playwright/test";

function watchErrors(page) {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) errors.push(message.text());
  });
  return errors;
}

test("a finished season shows its champion and the whole bracket, and a matchup opens its games", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/2025");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Postseason", exact: true }).click();
  await expect(page).toHaveURL(/\/2025\/postseason$/);
  await expect(page.getByRole("heading", { name: "Postseason", exact: true })).toBeVisible();
  await expect(page.getByText("Olympiacos Piraeus are the champions")).toBeVisible();

  // The bracket has every stage.
  for (const stage of ["Play-In", "Playoffs", "Final Four", "Final"]) {
    await expect(page.getByRole("heading", { name: stage, exact: true })).toBeVisible();
  }

  // A matchup opens its games.
  await page.getByRole("group", { name: "1 v 8" }).getByRole("button").first().click();
  await expect(page.getByText("Game 1")).toBeVisible();

  // The old address still works.
  await page.goto("/2025/playoffs");
  await expect(page).toHaveURL(/\/2025\/postseason$/);
  expect(errors).toEqual([]);
});

test("a season in progress shows a projected bracket and the race for it", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/2026/postseason");
  await expect(page.getByText("Projected bracket")).toBeVisible();
  await expect(page.getByText("Projected").first()).toBeVisible();
  await expect(page.getByText(/are the champions/)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Qualification race" })).toBeVisible();
  const race = page.locator(".race");
  for (const zone of ["Direct playoffs · 1–6", "Play-in · 7–10", "Outside · 11–20"]) await expect(race.getByText(zone)).toBeVisible();
  await expect(race.getByText("to #7", { exact: true })).toBeVisible();
  await race.getByRole("button", { name: "All 20 clubs" }).click();
  await expect(race.locator("a .team small")).toHaveCount(20);
  const ranks = await race.locator("a .team small").allTextContents();
  expect(ranks.map(Number)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  const margins = await race.locator("a strong").allTextContents();
  expect(margins).toHaveLength(20);
  for (const margin of margins) expect(margin).toMatch(/^Win gap to #\d+ (Level|[+-]\d+)/);
  expect(errors).toEqual([]);
});
