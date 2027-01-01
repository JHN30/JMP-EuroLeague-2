import { test, expect } from "@playwright/test";
import { ADVANCED, SEASON, TEAM_FLOW, mockGameApi } from "./support/game-fixtures";

async function openComparison(page, options = {}) {
  await mockGameApi(page, { advanced: ADVANCED, teamFlow: TEAM_FLOW, ...options });
  await page.goto(`/${SEASON}/games/1`);
  await page.getByRole("tab", { name: "Team comparison", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Team comparison", exact: true })).toHaveAttribute("aria-selected", "true");
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A mirrored row inside one group, by its label. A tip follows the label as " (tip)" screen-reader text and a
// lower-is-better row adds its note, so the label is matched up to either, never as the start of a longer label.
function row(page, group, label) {
  const name = new RegExp(`^${escape(label)}(?: \\(|Lower|$)`);
  return page
    .getByRole("region", { name: group, exact: true })
    .locator("div.border-b")
    .filter({ has: page.locator("div.text-center").filter({ hasText: name }) });
}

test("the game summary shows shared totals and extra chances", async ({ page }) => {
  await openComparison(page);

  const strip = page.locator("dl[aria-label='The game in numbers']");
  await expect(strip).toBeVisible();
  await expect(page.getByTestId("extra-chances")).toContainText("A +4 extra chances");
  for (const [label, value] of [["Pace", "70.0"], ["Possessions", "70.0"], ["Lead changes", "5"], ["Ties", "5"], ["Time tied", "3:31 (9%)"], ["Clutch time", "1:30"]]) {
    await expect(strip.locator("div", { has: page.locator("dt").filter({ hasText: new RegExp(`^${escape(label)}`) }) }).locator("dd")).toHaveText(value);
  }
});

test("rows keep their values, highlights and lower-is-better notes", async ({ page }) => {
  await openComparison(page);

  await expect(row(page, "Shooting", "Field goals")).toContainText("30-55 (54.5%)");
  await expect(row(page, "Shooting", "2PT")).toContainText("20-30 (66.7%)");
  const turnovers = row(page, "Ball and defense", "Turnovers");
  await expect(turnovers).toContainText("Lower is better");
  await expect(turnovers.locator(".comparison-highlight")).toContainText("10");
  await expect(row(page, "Efficiency", "Points per 100 possessions").locator(".comparison-highlight")).toContainText("114.0");
  await expect(row(page, "Four factors", "eFG%").locator(".comparison-highlight")).toContainText("59.0%");
  await expect(row(page, "Four factors", "TOV%").locator(".comparison-highlight")).toContainText("12.0%");
  // Steals per opponent possession: 7 / 70 and 9 / 70.
  await expect(row(page, "Rates and style", "Steal %")).toContainText("10.0%");
  await expect(row(page, "Rates and style", "Steal %")).toContainText("12.9%");
  await expect(row(page, "Where the points came from", "Bench points")).toContainText("12");
  await expect(row(page, "Rates and style", "Assisted baskets")).toContainText("19 of 30 (63.3%)");
  await expect(row(page, "Game flow", "Time in front")).toContainText("32:11 (80%)");
  await expect(row(page, "Rates and style", "Average possession")).toContainText("17.1 s");
});

test("a season average is a tick and a line, and the opponent's usual defense a second line", async ({ page }) => {
  await openComparison(page);

  // Team A has a season block; Team B has played too few games. So Team A's row has its average and no opponent
  // line, and Team B's row has no average but what Team A usually allows.
  const efg = row(page, "Four factors", "eFG%");
  await expect(efg.getByText("Season avg 55.0%")).toBeVisible();
  await expect(efg.locator("span[title='Season avg 55.0%']")).toHaveCount(1);
  await expect(efg.getByText(/Season avg/)).toHaveCount(1);
  await expect(efg.getByText("Opp allows 52.0%")).toBeVisible();
  await expect(efg.getByText(/Opp allows/)).toHaveCount(1);
  await expect(row(page, "Efficiency", "Points per 100 possessions").getByText("Opp allows 105.0")).toBeVisible();
  // ORB% allowed is 1 - the opponent's DRB%.
  await expect(row(page, "Four factors", "ORB%").getByText("Opp allows 30.0%")).toBeVisible();
  await expect(page.getByText("Season averages need at least 3 games, so they are hidden for a team that has played fewer.")).toBeVisible();
  // Rows without a season average have no bars.
});

test("a game without advanced stats, play-by-play figures or shots leaves those rows and groups out", async ({ page }) => {
  await mockGameApi(page);
  await page.goto(`/${SEASON}/games/1`);
  await page.getByRole("tab", { name: "Team comparison", exact: true }).click();

  await expect(page.getByRole("region", { name: "Shooting", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Efficiency", exact: true })).toHaveCount(0);
  await expect(row(page, "Four factors", "TOV%")).toHaveCount(0);
  await expect(row(page, "Rates and style", "Steal %")).toHaveCount(0);
  await expect(row(page, "Where the points came from", "Points in the paint")).toHaveCount(0);
  await expect(row(page, "Where the points came from", "Fast-break points")).toHaveCount(0);
  await expect(row(page, "Game flow", "Time in front")).toHaveCount(0);
  await expect(row(page, "Game flow", "Quarters won")).toContainText("3 of 4");
  await expect(page.locator("dl[aria-label='The game in numbers']")).toHaveCount(0);
  await expect(page.getByText(/Season averages|The tick on each bar/)).toHaveCount(0);
  await expect(page.locator("#game-detail-panel").getByText("—")).toHaveCount(0);
});

test("the Overview combines game flow with box score stats", async ({ page }) => {
  await mockGameApi(page, { teamFlow: TEAM_FLOW });
  await page.goto(`/${SEASON}/games/1`);

  const keyStats = page.getByRole("region", { name: "How the teams compared" });
  await expect(keyStats.getByText("Time in front")).toBeVisible();
  await expect(keyStats.getByText("Biggest lead")).toBeVisible();
  await expect(keyStats.getByText("Fast-break points")).toBeVisible();
  await expect(keyStats.getByText("Second-chance points")).toBeVisible();
  await expect(keyStats.getByText("Longest run")).toHaveCount(0);
  await expect(keyStats).toContainText("32:11 (80%)");
  await expect(keyStats.getByText("Field goals")).toBeVisible();
});
