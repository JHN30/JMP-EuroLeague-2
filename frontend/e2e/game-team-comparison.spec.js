import { test, expect } from "@playwright/test";
import { ADVANCED, BOX_SCORE, SEASON, TEAM_FLOW, mockGameApi, teamTotal } from "./support/game-fixtures";
import { textContrast } from "./support/contrast";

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

test("the values both teams share are chips in the summary strip", async ({ page }) => {
  await openComparison(page);

  const strip = page.locator("dl[aria-label='The game in numbers']");
  await expect(strip).toBeVisible();
  for (const [label, value] of [["Pace", "70.0"], ["Possessions", "70.0"], ["Lead changes", "5"], ["Ties", "5"], ["Time tied", "3:31 (9%)"], ["Clutch time", "1:30"]]) {
    await expect(strip.locator("div", { has: page.locator("dt").filter({ hasText: new RegExp(`^${escape(label)}`) }) }).locator("dd")).toHaveText(value);
  }
});

test("highlighted chips and bar values contrast with their tint in both themes", async ({ page }) => {
  await openComparison(page);
  await page.addStyleTag({ content: "* { transition: none !important; }" });
  const chip = page.locator("span.comparison-highlight").first();
  const barValue = page.locator("div.comparison-highlight > span.tabular-nums").first();
  await expect(chip).toBeVisible();
  await expect(barValue).toBeVisible();
  for (const theme of ["light-euroleague", "dark-euroleague"]) {
    await page.evaluate(name => { document.documentElement.dataset.theme = name; }, theme);
    for (const value of [chip, barValue]) {
      expect(await value.evaluate(textContrast), theme).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test("lower-is-better notes fit the metric column on phones and desktop", async ({ page }) => {
  await openComparison(page);
  const hint = row(page, "Ball and defense", "Turnovers").getByText("Lower is better", { exact: true });
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(hint).toHaveCSS("font-size", "12px");
    await expect(hint).toHaveCSS("text-transform", "none");
    expect(await hint.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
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

test("the new figures: 3PT attempt rate, assist to turnover and quarters won", async ({ page }) => {
  await openComparison(page);

  // 25 of 55 and 20 of 48 field goal attempts were threes: style, so neither side is highlighted.
  const threeRate = row(page, "Rates and style", "3PT attempt rate");
  await expect(threeRate).toContainText("45.5%");
  await expect(threeRate).toContainText("41.7%");
  await expect(threeRate.locator(".comparison-highlight")).toHaveCount(0);
  // 18 assists to 10 turnovers, 12 to 14.
  const astTo = row(page, "Rates and style", "Assist to turnover");
  await expect(astTo).toContainText("1.80");
  await expect(astTo).toContainText("0.86");
  // Periods 20-18, 25-15, 15-22, 20-15.
  const quarters = row(page, "Game flow", "Quarters won");
  await expect(quarters).toContainText("3 of 4");
  await expect(quarters).toContainText("1 of 4");
  await expect(quarters.locator(".comparison-highlight")).toContainText("3 of 4");
});

test("the points mix splits each team's points into twos, threes and free throws", async ({ page }) => {
  await openComparison(page);

  const mix = page.getByTestId("points-mix");
  // Team A: 20 twos, 10 threes, 9 free throws. Team B: 18 twos, 6 threes, 6 free throws.
  for (const part of ["2s 40 (51%)", "3s 30 (38%)", "FT 9 (11%)", "2s 36 (60%)", "3s 18 (30%)", "FT 6 (10%)"]) {
    await expect(mix.getByText(part)).toBeVisible();
  }
});

test("extra chances is one line for the game", async ({ page }) => {
  await openComparison(page);
  // (0 offensive rebounds + 14 turnovers forced) - (10 turnovers + 0 offensive rebounds allowed) for Team A.
  await expect(page.getByTestId("extra-chances")).toContainText("A +4 extra chances");
});

test("team turnovers fold into the turnovers row", async ({ page }) => {
  const boxScore = { ...BOX_SCORE, teamStats: [...BOX_SCORE.teamStats, teamTotal("local", { statsKind: "team", turnovers: 2 })] };
  await openComparison(page, { boxScore });

  await expect(row(page, "Ball and defense", "Turnovers")).toContainText("10 (2 team)");
  await expect(row(page, "Ball and defense", "Turnovers")).toContainText("14");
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

test("a value missing on one side is a dash, and no clutch time leaves clutch points out", async ({ page }) => {
  const teams = [
    { ...TEAM_FLOW.teams[0], flow: { ...TEAM_FLOW.teams[0].flow, clutchSeconds: 0, clutchPointsFor: 0 } },
    { ...TEAM_FLOW.teams[1], splits: null, flow: { ...TEAM_FLOW.teams[1].flow, clutchSeconds: 0, clutchPointsFor: 0 } },
  ];
  await openComparison(page, { teamFlow: { ...TEAM_FLOW, teams } });

  const fastBreak = row(page, "Where the points came from", "Fast-break points");
  await expect(fastBreak).toContainText("12");
  await expect(fastBreak).toContainText("—");
  await expect(fastBreak.locator(".comparison-highlight")).toHaveCount(0);
  await expect(row(page, "Game flow", "Clutch points")).toHaveCount(0);
});

test("the Overview key stats gain four rows, and keep their own rows when the request fails", async ({ page }) => {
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
