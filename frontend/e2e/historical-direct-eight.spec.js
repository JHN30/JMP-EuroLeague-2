import { test, expect } from "@playwright/test";
import { buildBracket, placements } from "../src/postseason/bracketModel.js";
import { tableTiers } from "../src/lib/seasonFormat.js";

const API = "http://localhost:3000/api";
const DIRECT_EIGHT_SEASONS = [
  { season: "2016", clubs: 16, rsGames: 30, counts: [240, 15, 4], podium: ["ULK", "OLY", "CSK", "MAD"] },
];

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

for (const { season, clubs, rsGames, counts, podium } of DIRECT_EIGHT_SEASONS) {
  test(`${season}: actual data, champion, placement and direct bracket match the verified era`, async ({ page, request }) => {
    const base = `${API}/seasons/E${season}`;
    const get = async (path) => {
      const response = await request.get(base + path);
      expect(response.ok(), path).toBe(true);
      return response.json();
    };
    const { format: actual } = await get("/format");
    expect(actual.status).toBe("completed");
    expect(actual.issues).toEqual([]);
    expect(actual.stages.map((stage) => stage.code)).toEqual(["RS", "PO", "FF"]);
    expect(actual.stages.map((stage) => stage.observed.gamesPlayed)).toEqual(counts);
    const { standings: rows } = await get("/phases/RS/standings");
    expect(rows).toHaveLength(clubs);
    expect(rows.every((row) => row.basic.gamesPlayed === rsGames && row.basic.qualified === (row.basic.position <= 8))).toBe(true);
    const { teams: actualTeams } = await get("/teams");
    const { series } = await get("/postseason-series");
    const bracket = buildBracket({ standings: rows, teams: actualTeams, series, regularSeasonDone: true, format: actual, tiers: tableTiers(actual, "RS") });
    expect(bracket.playoffs.every((slot) => slot.series && slot.winnerClubCode)).toBe(true);
    expect(bracket.semis.every((slot) => slot.series && slot.winnerClubCode)).toBe(true);
    expect(bracket.champion.clubCode).toBe(podium[0]);
    expect(placements(bracket).slice(0, 4).map((row) => row.club.clubCode)).toEqual(podium);
    await page.goto(`/${season}/postseason`);
    await expect(page.getByText(`${bracket.champion.name} are the champions`)).toBeVisible();
    await expect(page.getByRole("group", { name: "Third place", exact: true })).toBeVisible();
    await expect(page.locator(".bk-grid [role=group]")).toHaveCount(8);
    await page.getByText("How the postseason works", { exact: true }).click();
    await expect(page.getByText(new RegExp(`Each of the ${clubs} clubs`))).toContainText(`${rsGames} games`);
    await expect(page.locator("main")).not.toContainText(/Play-In|Play-in|top six|seventh to tenth/i);
    await page.getByRole("group", { name: "1 v 8", exact: true }).getByRole("button").first().click();
    await expect(page.locator(".scroll-mt-28").getByText(/Game 1/)).toBeVisible();
    await expect(page.locator(".scroll-mt-28 a[href*='/games/']").first()).toBeVisible();
  });
}

test("an ongoing direct-eight race uses eight places, but incomplete fixtures cannot clinch clubs", async ({ page, request }) => {
  const { format: actual } = await (await request.get(`${API}/seasons/E2016/format`)).json();
  let incomplete = false;
  await page.route(/\/seasons\/[^/]+\/postseason-series$/, (route) => route.fulfill({ json: { series: [] } }));
  await page.route(/\/seasons\/[^/]+\/format$/, (route) => route.fulfill({ json: { format: {
    ...actual, status: "ongoing", issues: incomplete ? [{ code: "GAME_COUNT", stage: "RS" }] : [],
    stages: actual.stages.map((stage) => ({ ...stage, dataState: stage.code === "RS" ? "partial" : "upcoming", observed: { ...stage.observed, gamesPlayed: stage.code === "RS" ? 200 : 0 } })),
  } } }));
  await page.goto("/2016/postseason");
  await expect(page.getByRole("heading", { name: "Race for the bracket" })).toBeVisible();
  // Two zones, measured against 9th and 8th: no Play-In zone between them.
  await expect(page.getByRole("heading", { name: "Playoffs 1-8", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Chasing \d+(-\d+)?$/ })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "vs 9th" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/Play-In|Play-in/);
  incomplete = true;
  await page.reload();
  await expect(page.getByText("The qualification race is unavailable while regular-season data is incomplete.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Race for the bracket" })).toHaveCount(0);
  await expect(page.getByText(/are the champions/)).toHaveCount(0);
});
