import { test, expect } from "@playwright/test";
import { stageDescription, tableTiers } from "../src/lib/seasonFormat.js";
import { buildBracket, placements } from "../src/postseason/bracketModel.js";

const API = "http://localhost:3000/api";
const EXCLUDED = ["CSK", "UNK", "DYR"];
const get = async (request, path) => {
  const response = await request.get(`${API}/seasons/2021${path}`);
  expect(response.ok(), path).toBe(true);
  return response.json();
};
const context = (page) => page.getByRole("complementary", { name: "Competition context" });
const warning = (page) => page.getByRole("complementary", { name: "2021-22 season: data caveat" });
const involvesExcluded = (game) => [game.localTeam?.clubCode, game.roadTeam?.clubCode].some((code) => EXCLUDED.includes(code));

async function allGames(request) {
  const games = [];
  for (let offset = 0; ; offset += 100) {
    const data = await get(request, `/games?limit=100&offset=${offset}&order=asc`);
    games.push(...data.games);
    if (!data.pagination.hasMore) return games;
  }
}

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

test("E2021 preserves both cohorts, corrected standings and archived performances", async ({ request }) => {
  const { format } = await get(request, "/format");
  expect(format).toMatchObject({ status: "completed", plannedClubs: 18, issues: [] });
  const rs = format.stages[0];
  expect(rs).toMatchObject({ code: "RS", plannedClubsPerGroup: 18, gamesPerClub: 34, observed: { gamesTotal: 306, gamesPlayed: 278 } });
  expect(rs.observed.clubs).toHaveLength(18);
  expect(rs.observed.groups[0].clubs).toHaveLength(15);
  expect(format.exceptions[0]).toMatchObject({ kind: "excludedClubs", countedGames: 28, decidedOn: "2022-03-22" });
  expect(stageDescription(rs, format)).toContain("planned format was 18 clubs");
  expect(stageDescription(rs, format)).toContain("15 eligible clubs remained, with 28 counted");

  const games = await allGames(request);
  expect(games).toHaveLength(327);
  const regular = games.filter((game) => game.phaseCode === "RS");
  expect(regular).toHaveLength(306);
  expect(regular.filter((game) => game.played && involvesExcluded(game))).toHaveLength(68);
  expect(regular.filter((game) => game.gameStatus === "Cancelled")).toHaveLength(28);
  expect(regular.filter((game) => !involvesExcluded(game) && game.played)).toHaveLength(210);
  const { round, standings } = await get(request, "/phases/RS/standings");
  expect(round).toBe(34);
  expect(standings).toHaveLength(15);
  expect(standings.every((row) => row.basic.gamesPlayed === 28 && !EXCLUDED.includes(row.clubCode))).toBe(true);
  expect(standings[0]).toMatchObject({ clubCode: "BAR", basic: { gamesWon: 21, gamesLost: 7 } });
  expect(standings[6]).toMatchObject({ clubCode: "MCO", basic: { position: 7 } });
  for (const row of standings) {
    expect((await get(request, `/teams/${row.clubCode}/games?status=scheduled&limit=100`)).games).toEqual([]);
  }
  expect((await get(request, "/games?status=scheduled&limit=100")).games).toEqual([]);

  const { teams } = await get(request, "/team-stats?phase=RS");
  expect(teams.find((row) => row.clubCode === "BAR").gamesPlayed).toBe(32);
  expect(teams.find((row) => row.clubCode === "CSK").gamesPlayed).toBe(24);
  const stats = await get(request, "/season-stats?phase=RS&mode=accumulated&limit=100");
  expect(stats.players.some((row) => EXCLUDED.includes(row.clubCode))).toBe(true);
  for (const kind of ["player-seasons", "single-games", "team-seasons", "team-games"]) {
    const records = await get(request, `/records/${kind}?metric=pointsScored`);
    expect(records.records.length).toBeGreaterThan(0);
  }
  const { series } = await get(request, "/postseason-series");
  const identities = await get(request, "/teams");
  const bracket = buildBracket({ standings, teams: identities.teams, series, regularSeasonDone: true, format, tiers: tableTiers(format, "RS") });
  expect(bracket.playIn).toEqual([]);
  expect(bracket.champion.clubCode).toBe("IST");
  expect(placements(bracket).slice(0, 4).map((row) => row.club.clubCode)).toEqual(["IST", "MAD", "BAR", "OLY"]);
});

test("played-annulled and cancelled games retain their evidence with distinct notes", async ({ page, request }) => {
  const games = await allGames(request);
  const archived = games.find((game) => game.played && game.phaseCode === "RS" && involvesExcluded(game));
  const cancelled = games.find((game) => game.gameStatus === "Cancelled");
  await page.goto(`/2021/games/${archived.gameCode}`);
  await expect(context(page)).toContainText("Archived played game");
  await expect(context(page)).toContainText("removed from the official regular-season standings");
  const box = await get(request, `/games/${archived.gameCode}/box-score`);
  expect(box.playerStats.length).toBeGreaterThan(0);
  await page.getByRole("tab", { name: "Box score", exact: true }).click();
  await expect(page.locator("main table").first()).toBeVisible();
  await page.goto(`/2021/games/${cancelled.gameCode}`);
  await expect(context(page)).toContainText("Cancelled fixture");
  await expect(context(page)).toContainText("not played");
  const eligibleOnly = games.find((game) => game.phaseCode === "RS" && !involvesExcluded(game));
  await page.goto(`/2021/games/${eligibleOnly.gameCode}`);
  await expect(page.getByRole("tab", { name: "Box score", exact: true })).toBeVisible();
  await expect(page.getByText("Loading competition context.")).toHaveCount(0);
  await expect(context(page)).toHaveCount(0);
  await expect(warning(page)).toHaveCount(0);
});

test("corrected standings, retained race, team form and remaining fixtures have context", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/2021/overview");
  await expect(page.getByText(/15 eligible clubs remained, with 28 counted/)).toBeVisible();
  await page.goto("/2021/standings");
  const correction = page.getByRole("complementary", { name: "Corrected standings" });
  await expect(correction).toContainText("CSKA Moscow, UNICS Kazan and Zenit St Petersburg");
  await expect(correction).toContainText("15 eligible clubs with 28 counted games each");
  await expect(warning(page)).toHaveCount(0);
  await expect(context(page)).toHaveCount(0);
  await page.goto("/2022/standings");
  await expect(page.getByRole("heading", { name: "Standings", exact: true })).toBeVisible();
  await expect(correction).toHaveCount(0);
  await page.goto("/2021/teams/BAR?phase=RS");
  await expect(page.getByText("Remaining", { exact: true }).locator("..")).toHaveText("Remaining0");
  await expect(page.getByText("Played", { exact: true }).locator("..")).toHaveText("Played28");
  await expect(page.getByText("League position", { exact: true }).locator("..")).toContainText("1st of 15");
  await page.goto("/2021/teams/CSK?phase=RS");
  await expect(context(page)).toContainText("This club was withdrawn on 2022-03-22");
  await expect(context(page)).toContainText("archived games and performances remain accessible");
});
