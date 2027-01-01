import { test, expect } from "@playwright/test";
import { SEASON, mockGameApi, shot } from "./support/game-fixtures";

// One attempt per zone for Team A, at the coordinates the spec lists, then two Restricted-area attempts for Team B and
// one shot without a location. Restricted area and Right wing 3 are made.
const ZONE_SHOTS = [
  ["Restricted area", "2FGM", 0, 50],
  ["In the paint", "2FGA", 200, 300],
  ["Left corner mid-range", "2FGA", 400, 100],
  ["Left wing mid-range", "2FGA", 350, 350],
  ["Central mid-range", "2FGA", 0, 500],
  ["Right wing mid-range", "2FGA", -350, 350],
  ["Right corner mid-range", "2FGA", -400, 100],
  ["Left corner 3", "3FGA", 700, 50],
  ["Left wing 3", "3FGA", 500, 480],
  ["Top of the key 3", "3FGA", 100, 700],
  ["Right wing 3", "3FGM", -500, 480],
  ["Right corner 3", "3FGA", -700, 50],
  ["Deep 3", "3FGA", 0, 950],
  ["Backcourt", "3FGA", 300, 1250],
];

const ZONE_NAMES = ZONE_SHOTS.map(([zone]) => zone);

function allShots() {
  return [
    ...ZONE_SHOTS.map(([, action, x, y], index) => shot(index + 1, "A", action, x, y)),
    shot(20, "B", "2FGM", 0, 40),
    shot(21, "B", "2FGA", 10, 60),
    shot(22, "A", "2FGA", -1, -1),
  ];
}

async function openShooting(page, options = {}) {
  await mockGameApi(page, { shots: allShots(), ...options });
  await page.goto(`/${SEASON}/games/1`);
  await page.getByRole("tab", { name: "Shooting", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Zone comparison" })).toBeVisible();
}

const zoneRow = (page, zone) => page.locator("tbody tr").filter({ has: page.getByRole("rowheader", { name: zone, exact: true }) });

// Team A's court is the first on the page, Team B's the second; the shot map and the zones each have their own.
const court = (page, side = 0) => page.getByRole("img", { name: /Shot chart, / }).nth(side);
const zoneCourt = (page, side = 0) => page.getByRole("img", { name: /Shooting zones, / }).nth(side);
// One side of the comparison, named by its team.
const side = (page, index) => page.getByRole("region", { name: ["Team A", "Team B"][index], exact: true });
const stat = (box, label) => box.locator("dl > div").filter({ hasText: new RegExp(`^${label}`) });
const openZones = (page) => page.getByRole("tab", { name: "Shooting zones", exact: true }).click();

test("each zone has its own shot on Team A's court, and Team B's court shades only its zone", async ({ page }) => {
  await openShooting(page);
  await openZones(page);

  await expect(zoneCourt(page).locator("[data-zone]")).toHaveCount(14);
  for (const zone of ZONE_NAMES) {
    await expect(zoneCourt(page).locator(`[data-zone="${zone}"]`)).toHaveCount(1);
  }
  await expect(zoneCourt(page).locator('path[data-zone="Restricted area"] title')).toHaveText("Restricted area · 1-1 (100.0%)");
  await expect(zoneCourt(page).locator('path[data-zone="Right wing 3"] title')).toHaveText("Right wing 3 · 1-1 (100.0%)");
  await expect(zoneCourt(page).locator('path[data-zone="Deep 3"] title')).toHaveText("Deep 3 · 0-1 (0.0%)");

  // Team B took two shots in the Restricted area and none elsewhere.
  await expect(zoneCourt(page, 1).locator("[data-zone]")).toHaveCount(1);
  await expect(zoneCourt(page, 1).locator('path[data-zone="Restricted area"] title')).toHaveText("Restricted area · 1-2 (50.0%)");
});

test("each zone of the table gets its own shot", async ({ page }) => {
  await openShooting(page);

  // The zones in three groups, each under its heading and closed by its subtotal.
  const zones = page.locator("section").filter({ has: page.getByRole("heading", { name: "Zone comparison" }) });
  expect(await zones.locator("tbody tr > :first-child").allTextContents()).toEqual([
    "Paint", ...ZONE_NAMES.slice(0, 2), "Paint total",
    "Mid-range", ...ZONE_NAMES.slice(2, 7), "Mid-range total",
    "Threes", ...ZONE_NAMES.slice(7), "Threes total",
    "Location unknown",
  ]);
  for (const zone of ZONE_NAMES) {
    // Team A took one of its 14 located shots in each zone.
    await expect(zoneRow(page, zone).locator("td").nth(0)).toHaveText("7.1%");
  }
  await expect(zoneRow(page, "Restricted area").locator("td").nth(1)).toHaveText("100.0%1-1");
  await expect(zoneRow(page, "Right wing 3").locator("td").nth(1)).toHaveText("100.0%1-1");
  await expect(zoneRow(page, "Deep 3").locator("td").nth(1)).toHaveText("0.0%0-1");

  // Team B took two shots in the Restricted area and none elsewhere: a share, and dashes without attempts.
  await expect(zoneRow(page, "Restricted area").locator("td").nth(2)).toHaveText("100.0%");
  await expect(zoneRow(page, "Restricted area").locator("td").nth(3)).toHaveText("50.0%1-2");
  await expect(zoneRow(page, "In the paint").locator("td").nth(2)).toHaveText("—");
  await expect(zoneRow(page, "In the paint").locator("td").nth(3)).toHaveText("—");
});

test("the tables follow the shot type and never the result, which only picks the markers", async ({ page }) => {
  await openShooting(page);
  await page.getByLabel(/^Result/).selectOption({ label: "Made" });
  await expect(court(page).locator("[data-zone]")).toHaveCount(2);
  await expect(zoneRow(page, "Left corner 3").locator("td").nth(0)).toHaveText("7.1%");
  await expect(stat(side(page, 0), "3PT")).toContainText("1-7");

  // Seven of Team A's shots are threes; the zones nobody shot a three from are left out.
  await page.getByLabel("Shot type").selectOption({ label: "3-pointers" });
  await expect(zoneRow(page, "Restricted area")).toHaveCount(0);
  await expect(zoneRow(page, "Left corner 3").locator("td").nth(0)).toHaveText("14.3%");
});

test("each court has the box score's free throws, the paint points and its own team's player list", async ({ page }) => {
  await openShooting(page);
  // Free throws come from the box score: Team A 9-9, Team B 6-8.
  await expect(stat(side(page, 0), "FT")).toContainText("9-9");
  await expect(stat(side(page, 1), "FT")).toContainText("75.0%");
  // One made Restricted-area shot each.
  await expect(stat(side(page, 0), "Paint pts")).toContainText("2");

  // One list per team, each over its own court and narrowing only that court.
  const list = (index) => side(page, index).getByRole("combobox", { name: /player$/ });
  expect(await list(0).locator("option").allTextContents()).toEqual(["All players", "AL ONE"]);
  expect(await list(1).locator("option").allTextContents()).toEqual(["All players", "BO UNO"]);
  await list(1).selectOption({ label: "BO UNO" });
  await expect(list(0)).toHaveValue("all");
  // The chosen player's own free throws, not the team's 6-8.
  await expect(stat(side(page, 1), "FT")).toContainText("6-8");
  await expect(stat(side(page, 0), "FT")).toContainText("9-9");

  // The shared filters still apply to both courts, and Clear puts back the players too.
  await page.getByLabel(/^Result/).selectOption({ label: "Made" });
  await expect(court(page, 0)).toHaveAccessibleName(/: 2 markers plotted$/);
  await expect(court(page, 1)).toHaveAccessibleName(/: 1 marker plotted$/);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(list(1)).toHaveValue("all");
  await expect(court(page, 0)).toHaveAccessibleName(/: 14 markers plotted$/);
});

test("the quarter and play-context tables split the shots, and the context table counts baskets, not FG%", async ({ page }) => {
  const shots = [
    shot(1, "A", "2FGM", 0, 50, { minute: 4, fastbreak: true }),
    shot(2, "A", "2FGA", 0, 60, { minute: 6 }),
    shot(3, "A", "3FGM", 500, 480, { minute: 25, pointsOffTurnover: true }),
    shot(4, "B", "2FGM", 0, 40, { minute: 7, secondChance: true }),
    shot(5, "B", "3FGM", -500, 480, { minute: 28, secondChance: true }),
  ];
  await openShooting(page, { shots });

  const quarters = page.locator("section", { has: page.getByRole("heading", { name: "Shooting by quarter" }) });
  expect(await quarters.locator("tbody th").allTextContents()).toEqual(["Q1", "Q3"]);
  await expect(quarters.locator("tbody tr").first()).toContainText("1-2");
  await expect(quarters.locator("tbody tr").nth(1)).toContainText("1-1");

  const contexts = page.locator("section", { has: page.getByRole("heading", { name: "Scoring by play context" }) });
  const contextRow = (label) => contexts.locator("tbody tr", { has: page.getByRole("rowheader", { name: label, exact: true }) });
  // Team A: one fast-break two and one three off a turnover; Team B: a two and a three on second chances.
  await expect(contextRow("Fast breaks").locator("td")).toHaveText(["1", "2 (more)", "0", "0"]);
  await expect(contextRow("Second chances").locator("td")).toHaveText(["0", "0", "2", "5 (more)"]);
  await expect(contextRow("Off turnovers").locator("td")).toHaveText(["1", "3 (more)", "0", "0"]);
  await expect(contexts.getByText("%")).toHaveCount(0);
});
