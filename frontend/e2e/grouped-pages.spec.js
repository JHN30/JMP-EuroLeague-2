import { test, expect } from "@playwright/test";
import { isGroupedTable } from "../src/standings/standingsGroups.js";
import { mockLayoutImages } from "./support/layout";

const API = "http://localhost:3000/api";
// 2012 stands for the shape; 2013-2015 use the same format.
const SEASONS = [2012];
const get = async (request, season, path) => {
  const response = await request.get(`${API}/seasons/${season}${path}`);
  expect(response.ok(), `${season}${path}`).toBe(true);
  return response.json();
};

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

for (const season of SEASONS) {
  test.describe(`${season} grouped pages`, () => {
    test.beforeEach(async ({ page }) => {
      await mockLayoutImages(page);
    });

    test("Home shows the Top 16 group tables with no league table or leader", async ({ page, request }) => {
      await page.goto(`/${season}/home`);
      const panel = page.locator("section", { has: page.getByRole("heading", { name: "Group tables" }) });
      await expect(panel).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("heading", { name: "League table" })).toHaveCount(0);
      for (const name of ["E", "F"]) {
        await expect(panel.getByRole("region", { name: `Group ${name}`, exact: true }).getByRole("listitem")).toHaveCount(8);
      }
      await expect(panel).toContainText("positions are within each group");
      // The team cards lead with the clutch team, and never name a league leader (a grouped table has one per group).
      await expect(page.getByTestId("home-kpi-strip")).toContainText("Clutch team");
      await expect(page.getByTestId("home-kpi-strip")).not.toContainText("Leader in wins");
      const { standings } = await get(request, season, "/phases/TS/standings");
      expect(isGroupedTable(standings)).toBe(true);
    });

    test("Games filters a round by group and labels each game", async ({ page, request }) => {
      const { standings } = await get(request, season, "/phases/RS/standings");
      const names = [...new Set(standings.map((row) => row.groupName))];
      expect(names).toEqual(["A", "B", "C", "D"]);
      await page.goto(`/${season}/games?phase=RS&round=3`);
      const select = page.getByLabel("Group", { exact: true });
      await expect(select).toBeVisible({ timeout: 30_000 });
      const cards = page.locator("a.fixture-card");
      await expect(cards).toHaveCount(12);
      for (const name of names) await expect(cards.filter({ hasText: `Group ${name}` })).toHaveCount(3);
      await select.selectOption("B");
      await expect(page).toHaveURL(/group=B/);
      await expect(cards).toHaveCount(3);
      await expect(cards.filter({ hasText: "Group B" })).toHaveCount(3);
      await page.reload();
      await expect(select).toHaveValue("B");
      await expect(cards).toHaveCount(3);
      await page.getByRole("tab", { name: "Top 16" }).click();
      await expect(page).not.toHaveURL(/group=/);
      await expect(select).toHaveValue("");
      await expect(page.locator("a.fixture-card").first()).toContainText(/Group [EF]/);
    });

    test("a game header and the team page state the place within the group", async ({ page, request }) => {
      const { standings } = await get(request, season, "/phases/RS/standings");
      const club = standings.find((row) => row.groupName === "D" && row.basic.position === 1);
      await page.goto(`/${season}/teams/${club.clubCode}?phase=RS`);
      const snapshot = page.getByRole("region", { name: "Phase snapshot" });
      await expect(snapshot).toContainText(/Group\s*1st in Group D/, { timeout: 30_000 });
      await expect(page.locator("main")).not.toContainText("of 24");

      const { games } = await get(request, season, "/games?phase=RS&round=3&limit=100");
      await page.goto(`/${season}/games/${games[0].gameCode}`);
      await expect(page.locator("main")).toContainText(`${games[0].groupName} · Round 3`, { timeout: 30_000 });
    });

    test("team Leaders and Compare say adjusted ratings are unavailable across groups", async ({ page, request }) => {
      const adjusted = await get(request, season, "/advanced/standings?scope=RS");
      expect(adjusted.standings.every((row) => row.connected === false && row.srs === null)).toBe(true);
      await page.goto(`/${season}/leaders?scope=teams&phase=RS`);
      await expect(page.getByText(/played in separate groups and did not face/)).toBeVisible({ timeout: 30_000 });
      // The SRS card stays and says why it is empty, and so does its full leaderboard.
      const unrated = /groups that never met, so they can't be rated against one another/;
      const srsCard = page.locator(".panel", { has: page.getByRole("heading", { name: "Simple rating (SRS)", exact: true }) });
      await expect(srsCard.getByText(unrated)).toBeVisible();
      await expect(srsCard).not.toContainText("No one yet.");
      await srsCard.getByRole("button", { name: "See the full leaderboard" }).click();
      await expect(page.locator("main").getByText(unrated)).toBeVisible();
      await expect(page.getByText("No teams match.")).toHaveCount(0);

      const { standings } = await get(request, season, "/phases/RS/standings");
      const a = standings.find((row) => row.groupName === "A" && row.basic.position === 1);
      const b = standings.find((row) => row.groupName === "B" && row.basic.position === 1);
      await page.goto(`/${season}/compare?teamA=${a.clubCode}&teamB=${b.clubCode}&phase=RS`);
      await expect(page.getByText(/played in separate groups/)).toBeVisible({ timeout: 30_000 });
      await page.getByRole("tab", { name: "Statistics" }).click();
      await expect(page.getByText(/played in separate groups and did not face/)).toBeVisible();
    });
  });
}
