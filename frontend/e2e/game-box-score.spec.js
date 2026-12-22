import { test, expect } from "@playwright/test";
import { ADVANCED, BOX_SCORE, SEASON, mockGameApi, openBoxScore, teamTotal } from "./support/game-fixtures";

const mockApi = mockGameApi;

test.describe("metric definitions", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 800 } });

  test("a dotted label reveals its definition by touch and focus", async ({ page }) => {
    await mockApi(page);
    await page.goto(`/${SEASON}/games/1`);
    await openBoxScore(page);
    const header = page.locator(".box-score-table thead").first();
    const points = header.locator(".header-tip-label").filter({ hasText: /^PTS/ }).first();
    await expect(points).toHaveCSS("text-decoration-line", "underline");
    await expect(points).toHaveCSS("text-decoration-style", "dotted");
    const tip = page.getByRole("tooltip").filter({ hasText: /points/i });
    await points.evaluate(el => el.scrollIntoView({ block: "center", inline: "nearest" }));
    await points.tap();
    await expect(tip).toHaveCSS("opacity", "1");
    await points.tap();
    await expect(tip).toBeHidden();
    await points.focus();
    await expect(tip).toBeVisible();
    await points.blur();
    await expect(tip).toBeHidden();
  });
});

test("phone box scores keep the player name pinned through the last statistic", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await mockApi(page, { advanced: ADVANCED });
  await page.goto(`/${SEASON}/games/1`);
  await openBoxScore(page);
  for (const view of ["Traditional", "Advanced"]) {
    await page.getByRole("tab", { name: view, exact: true }).click();
    const table = page.locator(".box-score-table").first();
    if (view === "Traditional") {
      const headers = table.locator("thead th");
      await expect(headers.nth(4)).toBeInViewport({ ratio: 1 });
      expect((await headers.allTextContents()).slice(1, 5).map((text) => text.split(" ")[0])).toEqual(["MIN", "PTS", "REB", "AST"]);
      await expect(table.locator("tfoot tr").first().locator("td").nth(3)).toHaveText("40");
    }
    const name = table.locator(".box-score-name").first();
    await expect(name).toContainText("SAM STARTER");
    const before = await name.boundingBox();
    const scroller = table.locator("..");
    await scroller.evaluate(el => { el.scrollLeft = el.scrollWidth; });
    await expect.poll(() => scroller.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    await expect(name).toHaveCSS("opacity", "1");
    expect((await name.boundingBox()).x).toBeCloseTo(before.x);
    await expect(table.locator("tbody tr").first().locator("td").last()).toBeInViewport();
  }
});

test("the box score tables show whole numbers, and list players who did not play apart", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await mockApi(page);
  await page.goto(`/${SEASON}/games/1`);
  await openBoxScore(page);

  const tables = page.locator("table");
  await expect(tables).toHaveCount(2);

  // No fractional ".0" anywhere in either table.
  for (const text of await tables.allInnerTexts()) expect(text).not.toMatch(/\d\.0/);

  // Starters first even with fewer minutes, then the bench; the player with no minutes is not a row.
  const teamA = tables.nth(0).locator("tbody tr");
  await expect(teamA).toHaveCount(2);
  await expect(teamA.nth(0)).toContainText("SAM STARTER");
  await expect(teamA.nth(1)).toContainText("BO BENCH");
  await expect(teamA.nth(0)).toContainText("10-12");
  await expect(teamA.nth(0)).toContainText("9-9");
  await expect(page.getByText("Did not play:")).toBeVisible();
  await expect(page.getByRole("link", { name: "SID SITTER" })).toBeVisible();

  // The Team comparison tab reads the same numbers.
  await page.getByRole("tab", { name: "Team comparison" }).click();
  await expect(page.getByText("20-30 (66.7%)")).toBeVisible();
  // Percentages keep their decimal ("100.0%"); counts and made-attempted lines must not.
  await expect(page.locator("#game-detail-panel")).not.toContainText(/\d\.0(?![\d%])/);
});

// The feed's team rows: credited to the team, not a player. Team A has team rebounds; Team B a team turnover and steal.
// The feed's total +/- is the players' sum (five times the margin), which the Total row must not show.
const WITH_TEAM_ROWS = {
  ...BOX_SCORE,
  teamStats: [
    ...BOX_SCORE.teamStats.map((row) => ({ ...row, plusMinus: row.side === "local" ? 50 : -50 })),
    teamTotal("local", { statsKind: "team", timePlayed: 0, totalRebounds: 3, offensiveRebounds: 2, defensiveRebounds: 1, valuation: 3 }),
    teamTotal("road", { statsKind: "team", timePlayed: 0, turnovers: 2, steals: 1, valuation: -1 }),
  ],
};

// Column positions in the traditional table: Player is 0, then MIN, PTS, 2PT, 3PT, FT, REB, OREB, DREB, AST, STL, TO,
// BLK, BLKA, FC, FD, +/-, PIR.
const TRADITIONAL = { min: 1, pts: 2, reb: 6, oreb: 7, dreb: 8, ast: 9, stl: 10, to: 11, plusMinus: 16, pir: 17 };

test("the Total row shows the score margin and a Team line carries the team's own stats", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await mockApi(page, { boxScore: WITH_TEAM_ROWS, advanced: ADVANCED });
  await page.goto(`/${SEASON}/games/1`);
  await openBoxScore(page);

  const footers = page.locator("tfoot");
  const teamA = footers.nth(0).locator("tr");
  const teamB = footers.nth(1).locator("tr");
  await expect(teamA).toHaveCount(2);
  await expect(teamB).toHaveCount(2);

  // Team A won 80-70: +10 and -10, not the feed's +50 and -50.
  await expect(teamA.nth(1).locator("td").nth(TRADITIONAL.plusMinus)).toHaveText("+10");
  await expect(teamB.nth(1).locator("td").nth(TRADITIONAL.plusMinus)).toHaveText("-10");

  // The Team line sits above Total, with values only where the team row has them.
  const lineA = teamA.nth(0).locator("td");
  await expect(lineA.nth(0).getByText("Team", { exact: true })).toBeVisible();
  await expect(lineA.nth(TRADITIONAL.reb)).toHaveText("3");
  await expect(lineA.nth(TRADITIONAL.oreb)).toHaveText("2");
  await expect(lineA.nth(TRADITIONAL.dreb)).toHaveText("1");
  await expect(lineA.nth(TRADITIONAL.pir)).toHaveText("3");
  for (const column of [TRADITIONAL.min, TRADITIONAL.pts, TRADITIONAL.ast, TRADITIONAL.to, TRADITIONAL.plusMinus]) {
    await expect(lineA.nth(column)).toHaveText("");
  }
  const lineB = teamB.nth(0).locator("td");
  await expect(lineB.nth(TRADITIONAL.to)).toHaveText("2");
  await expect(lineB.nth(TRADITIONAL.stl)).toHaveText("1");
  await expect(lineB.nth(TRADITIONAL.pir)).toHaveText("-1");
  await expect(lineB.nth(TRADITIONAL.reb)).toHaveText("");

  await lineA.nth(0).locator(".header-tip-label").hover();
  await expect(page.getByRole("tooltip").filter({ hasText: "credited to the team rather than a player" })).toBeVisible();

  // None of the Advanced view's columns come from the team row, so it has no Team line.
  await page.getByRole("tab", { name: "Advanced", exact: true }).click();
  await expect(footers.nth(0).locator("tr")).toHaveCount(1);
  await expect(page.locator("tfoot td:first-child").getByText("Team", { exact: true })).toHaveCount(0);
});

test("a side whose team row has nothing to show gets no Team line", async ({ page }) => {
  const emptyTeamRow = { ...BOX_SCORE, teamStats: [...BOX_SCORE.teamStats, teamTotal("local", { statsKind: "team", timePlayed: 0 })] };
  await mockApi(page, { boxScore: emptyTeamRow });
  await page.goto(`/${SEASON}/games/1`);
  await openBoxScore(page);

  await expect(page.locator("tfoot").nth(0).locator("tr")).toHaveCount(1);
  await expect(page.locator("tfoot").nth(1).locator("tr")).toHaveCount(1);
});

test("box score panels follow keyboard selection and have unique tab IDs", async ({ page }) => {
  await mockApi(page, { advanced: ADVANCED });
  await page.goto(`/${SEASON}/games/1`);
  await page.getByRole("tab", { name: "Box score" }).press("Enter");
  await expect(page.getByRole("tabpanel", { name: "Box score", exact: true })).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Traditional" })).toBeVisible();
  await page.getByRole("tab", { name: "Advanced" }).press("Enter");
  await expect(page.getByRole("tabpanel", { name: "Advanced" })).toBeFocused();
  const ids = await page.getByRole("tab").evaluateAll((tabs) => tabs.map((tab) => tab.id));
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).not.toContain("");
});
