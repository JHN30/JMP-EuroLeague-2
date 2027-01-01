import { test, expect } from "@playwright/test";
import { mockLayoutImages } from "./support/layout";

test.beforeAll(async ({ request }) => {
  expect((await (await request.get("http://localhost:3000/api/health")).json()).target).toBe("local");
});
test.beforeEach(async ({ page }) => mockLayoutImages(page));

test("split cards share the table's rank and breakdown cards show none", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/2026/standings?view=home");
  const cards = page.locator(".split-leaders");
  const [rates, margins] = [cards.locator("section").nth(0), cards.locator("section").nth(1)];
  await expect(rates.getByRole("button")).toHaveCount(4);
  const table = await page
    .locator(".club-line")
    .evaluateAll((rows) => rows.map((row) => "#" + row.querySelector(".pos b").textContent + row.querySelector(".club-word").textContent));
  const shown = (card) =>
    card
      .getByRole("button")
      .evaluateAll((all) => all.map((b) => b.querySelector("small").textContent + b.querySelector(".club-word").textContent));
  expect(await shown(rates)).toEqual(table.slice(0, 4));
  for (const entry of await shown(margins)) expect(table).toContain(entry);
  await expect(margins).toContainText("Numbers show home rank.");
  await expect(page.getByRole("combobox", { name: "Breakdown" })).toHaveAccessibleDescription("Uses Overall results and replaces Home.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("combobox", { name: "Breakdown" }).selectOption("margins");
  await expect(cards.getByText("Record in games decided by 3 or fewer.")).toBeVisible();
  await expect(cards.locator("button small")).toHaveCount(0);
});

test("race separates the schedule from the replay and keeps a group's own round numbers", async ({ page, request }) => {
  const get = async (path) => (await request.get("http://localhost:3000/api/seasons/" + path)).json();
  const [{ rounds }, { format }] = await Promise.all([get("2026/phases/RS/standings/race"), get("2026/format")]);
  const last = rounds.at(-1).round;
  const scheduled = format.stages.find((stage) => stage.code === "RS").gamesPerClub;
  expect(scheduled).toBeGreaterThan(last);
  await page.goto("/2026/standings?mode=race");
  const slider = page.getByRole("slider");
  await expect(slider).toHaveAttribute("aria-valuetext", "Round " + last + " of " + scheduled);
  await expect(slider).toHaveAttribute("max", String(last));
  await expect(page.getByRole("button", { name: "Replay to R" + last })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next round" })).toBeDisabled();

  await page.goto("/2012/standings?phase=TS&group=E&mode=race");
  await expect(slider).toHaveAttribute("aria-valuetext", "Top 16: Round 14");
  await expect(page.locator(".graph svg text[text-anchor=middle]").last()).toHaveText("14");
  await page.getByRole("button", { name: "Previous round" }).click();
  await expect(page).toHaveURL(/step=23/);
  await expect(slider).toHaveAttribute("aria-valuetext", "Top 16: Round 13");
  await page.goto("/2012/standings?phase=TS&group=E&mode=advanced");
  await expect(page.locator("#advanced-ranking")).toContainText("through Round 14");
  await expect(page.getByRole("combobox", { name: "Round", exact: true }).locator("option:checked")).toHaveText("R14");
});

test("the race chart lists every named club's positions and labels the gray teams", async ({ page }) => {
  await page.goto("/2025/standings?mode=race");
  const chart = page.locator(".graph svg");
  const positions = page.getByRole("table", { name: "Position after each round" });
  const names = page.locator(".round-info h3");
  await expect(positions.getByRole("columnheader")).toHaveCount(3);
  await expect(positions.getByRole("row")).toHaveCount(39);
  for (const heading of (await positions.getByRole("columnheader").allTextContents()).slice(1)) {
    await expect(chart).toHaveAccessibleName(new RegExp(heading));
  }
  const compare = page.getByRole("combobox", { name: "Compare", exact: true });
  await compare.selectOption("all");
  await expect(names).toHaveCount(1);
  await expect(page.locator(".plot-key")).toContainText("Other teams, for context");
  await compare.selectOption("none");
  await expect(positions.getByRole("columnheader")).toHaveCount(2);
  await expect(page.locator(".plot-key .others")).toHaveCount(0);
});

test("reversing a metric keeps its ranks and Explained keeps the metric", async ({ page }) => {
  await page.goto("/2026/standings?mode=advanced");
  const caption = page.locator("#advanced-ranking");
  const ranks = page.locator(".stats-grid td.rank-cell");
  await expect(caption).toContainText("Highest first. #1 has the highest value. The tick marks the median");
  const order = await ranks.allTextContents();
  await page.getByRole("button", { name: "Sort by Net rating" }).click();
  await expect(caption).toContainText("Lowest first. #1 has the highest value.");
  expect((await ranks.allTextContents()).map(Number).sort((a, b) => a - b)).toEqual(order.map(Number));
  await expect(ranks.first()).toHaveText("20");
  await page.getByRole("button", { name: "Sort by Defensive rating" }).click();
  await page.getByRole("tab", { name: "Explained", exact: true }).click();
  const explain = page.getByRole("combobox", { name: "Explain" });
  await expect(explain).toHaveValue("defensiveRating");
  // Fewer points allowed than average is good, so only the positive values carry the weak color.
  await explain.selectOption("relativeDefensiveRating");
  await expect(page.locator(".bars .book-caption")).toContainText("Relative defense");
  const wrong = await page
    .locator(".bars button")
    .evaluateAll((rows) =>
      rows
        .filter((row) => Boolean(row.querySelector(".negative")) !== row.lastElementChild.textContent.startsWith("+"))
        .map((row) => row.textContent),
    );
  expect(wrong.filter((text) => !/[+-]?0\.0$/.test(text))).toEqual([]);
});

test("failed results keep the official table, show no invented figures and recover in place", async ({ page }) => {
  let down = true;
  await page.route(/\/phases\/RS\/results/, (route) => (down ? route.fulfill({ status: 503, json: {} }) : route.continue()));
  await page.goto("/2026/standings?detail=PAN");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Game results are unavailable.", { timeout: 20_000 });
  const row = page.locator("#row-PAN");
  await expect(page.locator(".club-line")).toHaveCount(20);
  const official = await row.locator(".n1, .n2").allTextContents();
  expect(official.every((text) => Number(text) > 0)).toBe(true);
  await expect(row.locator(".n10")).toHaveText("—");
  await expect(row.locator(".n11")).toHaveText("—");
  await expect(page.locator(".club-detail")).toContainText("Game results are unavailable.");
  await expect(page.locator(".club-detail dd")).toHaveText(["—", "—", "—", "—"]);
  await page.getByRole("tab", { name: "Home", exact: true }).click();
  await expect(row.locator(".n0")).toHaveText("—");
  await expect(page.locator(".club-line .pos b").first()).toHaveText("—");
  await page.goBack();
  await expect(row.locator(".name-button")).toHaveAttribute("aria-expanded", "true");
  down = false;
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".results-list a")).toHaveCount(5);
  await expect(alert).toHaveCount(0);
  await expect(row.locator(".n11")).toHaveText(/^\d+[WL]$/);
  await expect(page).toHaveURL(/detail=PAN/);
});

test("a failed standings request still offers the full error and retry", async ({ page }) => {
  let down = true;
  await page.route(/\/phases\/RS\/standings$/, (route) => (down ? route.fulfill({ status: 503, json: {} }) : route.continue()));
  await page.goto("/2026/standings");
  await expect(page.getByRole("alert")).toContainText("Could not load standings.", { timeout: 20_000 });
  await expect(page.locator(".club-line")).toHaveCount(0);
  down = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".club-line")).toHaveCount(20);
});
