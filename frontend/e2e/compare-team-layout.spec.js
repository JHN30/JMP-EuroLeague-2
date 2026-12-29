import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

// The Statistics, Rosters and Trends tabs of an opened team comparison: data checks only.
const API = "http://localhost:3000/api/seasons";
async function liveSeason(page) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  const { teams } = await (await page.request.get(`${API}/${code}/teams`)).json();
  return { slug, code, teams };
}

async function openTab(page, slug, teams, tab) {
  await page.goto(`/${slug}/compare?teamA=${teams[0].clubCode}&teamB=${teams[1].clubCode}`);
  await page.getByRole("tab", { name: tab, exact: true }).click({ timeout: 30_000 });
}

test("every statistic is one row with both clubs' places, the better side marked and counted", async ({ page }) => {
  test.setTimeout(60_000);
  const { slug, teams } = await liveSeason(page);
  await openTab(page, slug, teams, "Statistics");
  const panel = page.getByRole("region", { name: "Statistics compared" });
  await expect(panel.locator("li").first()).toBeVisible({ timeout: 30_000 });
  const rows = await panel.locator("li").evaluateAll((items) =>
    items.map((item) => ({
      better: item.dataset.better ?? null,
      ranks: [...item.querySelectorAll("[title$=' clubs']")].map((rank) => rank.textContent.trim()),
      marked: item.querySelector(".stat-leading")?.classList.contains("side-a") ? "a" : item.querySelector(".stat-leading") ? "b" : null,
    })),
  );
  expect(rows.length).toBeGreaterThan(20);
  for (const row of rows) {
    expect(row.ranks.length).toBe(2);
    for (const rank of row.ranks) expect(rank).toMatch(/^\d+(st|nd|rd|th)$/);
    expect(row.marked).toBe(row.better === "level" ? null : row.better);
  }
  const count = (side) => rows.filter((row) => row.better === side).length;
  const level = count("level");
  await expect(panel.getByTestId("stats-summary")).toHaveText(new RegExp(` better on ${count("a")} · .+ better on ${count("b")}${level ? ` · ${level} level` : ""}$`));
});

test("Trends shows phase records, per-game margins and expandable common opponents", async ({ page }) => {
  const { slug, teams } = await liveSeason(page);
  await openTab(page, slug, teams, "Trends");
  const types = page.getByRole("region", { name: "Game types" });
  await expect(types.getByRole("table")).toBeVisible();
  const labels = await types.locator("tbody th").allInnerTexts();
  expect(labels.slice(0, 4)).toEqual(["Home", "Away", "Close games (5 or fewer)", "Decided by 15+"]);
  if (labels.length > 4) expect(labels.slice(4).map((label) => label.replace(/\d+/, "N"))).toEqual(["Against the top N", "Against the bottom N"]);
  for (const value of await types.locator("td").allInnerTexts()) expect(value).toMatch(/^(\d+–\d+|—)/);

  const common = page.getByRole("region", { name: "Common opponents" });
  const rows = common.locator("details");
  const show = common.getByRole("button", { name: /Show all/ });
  if (await show.count()) {
    await expect(rows).toHaveCount(5);
    await show.click();
  }
  if ((await rows.count()) === 0) {
    await expect(common).toContainText("have not played the same opponent");
    return;
  }
  const leads = [0, 0];
  for (const row of await rows.all()) {
    const margins = await row.locator("summary b").evaluateAll((cells) => cells.map((cell) => Number(cell.lastChild.textContent.replace("−", "-"))));
    expect(margins.every(Number.isFinite)).toBe(true);
    if (margins[0] !== margins[1]) leads[margins[0] > margins[1] ? 0 : 1]++;
  }
  const counts = common.getByTestId("common-summary").locator("strong");
  for (const i of [0, 1]) await expect(counts.nth(i)).toHaveText(new RegExp(" · " + leads[i] + "$"));
  await rows.first().locator("summary").press("Enter");
  await expect(rows.first().getByRole("link").first()).toHaveAttribute("href", /\/games\//);
});

test("Trends aligns recent games, switches to the log and resets for short phases", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/2024/compare?teamA=ULK&teamB=PAN&phase=RS&tab=trends");
  const form = page.getByRole("region", { name: "Recent form" });
  await form.getByRole("button", { name: "Last 5" }).click();
  await form.getByRole("button", { name: /^Scored/ }).click();
  const slider = form.getByRole("slider");
  await expect(slider).toHaveAttribute("max", "4");
  await slider.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext", "1 game ago");
  await form.getByRole("button", { name: "3-game average" }).click();
  await expect(form.locator(".trace .selected-point")).toHaveCount(2);
  await form.getByRole("button", { name: "Game by game", exact: true }).click();
  await expect(form.getByRole("combobox")).toHaveValue("scored");
  await expect(form.getByRole("listitem")).toHaveCount(5);
  await form.getByRole("combobox").selectOption("allowed");
  await form.getByRole("button", { name: "Full phase" }).click();
  await expect(form.getByRole("listitem")).toHaveCount(34);
  await page.getByLabel("Comparison phase").selectOption("PI");
  await expect(form).toContainText("Form needs four games each");
  await expect(form).toContainText("Try another phase");
  await expect(form.getByRole("listitem")).toHaveCount(0);
});

test("Rosters remembers picks per position and ranks each rotation on one scale", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: HEIGHT });
  await page.goto("/2026/compare?teamA=ULK&teamB=PAN&phase=RS&tab=rosters");
  const matchup = page.getByRole("region", { name: "Position matchups" });
  const player = matchup.getByRole("combobox").first();
  const link = matchup.getByRole("link", { name: /Compare players/ });
  await expect(link).toHaveAttribute("href", /playerA=.+&playerB=.+&phase=RS$/);
  await player.selectOption({ index: 1 });
  const picked = await player.inputValue();
  await expect(link).toHaveAttribute("href", new RegExp("playerA=" + picked + "&"));
  for (const position of ["Forwards", "Centers", "All", "Guards"]) {
    await matchup.getByRole("button", { name: position, exact: true }).click();
    await expect(matchup.getByRole("combobox")).toHaveCount(2);
    await expect(link).toBeVisible();
  }
  await expect(player).toHaveValue(picked);

  const depth = page.getByRole("region", { name: "Rotation depth" });
  const ranks = depth.locator(".rank-row");
  await expect(ranks).toHaveCount(5);
  await depth.getByRole("button", { name: "Points", exact: true }).click();
  await expect(depth.getByText(/Estimated share of points/)).toBeVisible();
  const widths = await ranks.first().locator(".track span").evaluateAll((bars) => bars.map((bar) => parseFloat(bar.style.width)));
  expect(Math.max(...widths)).toBeCloseTo(100);
  expect(Math.min(...widths)).toBeLessThan(100);
  await ranks.first().getByRole("button").press("Enter");
  await expect(ranks.first().getByRole("link")).toHaveAttribute("href", /phase=RS$/);
  await depth.getByRole("button", { name: /Show all/ }).click();
  expect(await ranks.count()).toBeGreaterThan(5);
  await depth.getByRole("button", { name: "Guards" }).click();
  await expect(ranks.first()).toContainText("Guard");
  await expect(depth.getByRole("link")).toHaveCount(0);

  const tables = page.getByRole("table");
  await expect(tables).toHaveCount(2);
  const rows = tables.last().locator("tbody tr");
  await expect(rows).toHaveCount(16);
  const include = page.getByRole("checkbox", { name: "Include players with no games" });
  await include.check();
  await expect(rows).toHaveCount(17);
  await include.uncheck();
  await expect(rows).toHaveCount(16);
  await tables.first().getByRole("button", { name: "Sort both teams by PTS" }).click();
  for (const table of await tables.all()) {
    await expect(table.locator('[aria-sort="descending"]')).toContainText("PTS");
    const points = (await table.locator("tbody .ordered").allInnerTexts()).map(Number);
    expect(points).toEqual([...points].sort((a, b) => b - a));
  }
  await page.locator(".profile summary").click();
  const profile = page.getByRole("region", { name: "Rosters compared" });
  await expect(profile.locator(".fact", { hasText: "Returning minutes" })).toHaveText(/\d+%.*\d+%$/);
});

test("Rosters keeps the playoff phase, explains wider impact data and handles an empty Play-In on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/2024/compare?teamA=ULK&teamB=PAN&phase=PO&tab=rosters");
  const matchup = page.getByRole("region", { name: "Position matchups" });
  await expect(matchup.getByRole("link", { name: /Compare players/ })).toHaveAttribute("href", /phase=PO$/);
  await expect(matchup.getByText(/Win Shares/)).toHaveCount(0);
  // A compressed six-column summary can wrap digits even when the page itself fits.
  const summary = matchup.locator(".position-summary .fact");
  await expect(summary).toHaveCount(6);
  const columns = await summary.evaluateAll((cells) => new Set(cells.map((cell) => cell.offsetLeft)).size);
  expect(columns).toBe(2);
  await page.getByRole("button", { name: "Impact", exact: true }).click();
  await expect(page.getByText(/entire postseason/)).toBeVisible();
  await page.getByRole("group", { name: "Show roster" }).getByRole("button").last().click();
  await page.getByLabel("Sort both rosters by").selectOption("tsPct");
  await expect(page.getByRole("table").locator("tbody tr").first().locator("td:visible")).toHaveCount(6);
  await page.getByRole("button", { name: /Highest first/ }).click();
  await expect(page.getByText("Both teams sorted by TS% ↑")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByLabel("Comparison phase").selectOption("PI");
  await expect(page.getByText("Neither team has played in this phase.")).toBeVisible();
  await page.locator(".profile summary").click();
  await expect(page.locator(".profile .fact", { hasText: "Returning minutes" })).toHaveText(/—.*—$/);
});

test("Statistics highlights open the matching category and the table keeps the selected row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/2026/compare?teamA=ULK&teamB=PAN&phase=RS&tab=statistics");
  const category = page.getByRole("combobox", { name: "Category" });
  await category.selectOption("Record");
  await page.getByRole("button", { name: "Lowest", exact: true }).click();
  const pick = page.locator(".stat-picks button").first();
  const label = await pick.locator("span").first().innerText();
  await pick.press("Enter");
  await expect(category).toHaveValue("");
  const opened = page.locator(".stat-sheet button[aria-expanded=true]");
  await expect(opened).toBeFocused();
  await expect(opened).toContainText(label);
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await expect(opened.locator(".stat-delta")).toBeVisible();
  await opened.press("Escape");
  await expect(opened).toHaveCount(0);
  await category.selectOption("Playmaking");
  const turnovers = page.locator(".stat-sheet li").filter({ hasText: "Turnovers ↓" });
  const [a, b] = (await turnovers.locator("b").allTextContents()).map(Number);
  const difference = Number((a - b).toFixed(2));
  await expect(turnovers).toHaveAttribute("data-better", a === b ? "level" : a < b ? "a" : "b");
  await expect(turnovers.locator(".stat-delta")).toHaveText((difference > 0 ? "+" : "") + String(difference).replace("-", "−"));
  await expect(page.locator(".stat-sheet li").filter({ hasText: "Pace" })).not.toHaveAttribute("data-better");
});

test("both Statistics layouts end with aligned rows on wide screens", async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 864 });
  await page.goto("/2026/compare?teamA=ULK&teamB=PAN&phase=RS&tab=statistics");
  await expect(page.getByTestId("stats-summary")).toBeVisible();
  const lastRows = page.locator(".stat-sheets > div > section:last-child li:last-child");
  for (const name of ["Head-to-head", "Table"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(lastRows).toHaveCount(2);
    const [left, right] = await lastRows.evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().bottom));
    expect(Math.abs(left - right)).toBeLessThan(2);
  }
});
