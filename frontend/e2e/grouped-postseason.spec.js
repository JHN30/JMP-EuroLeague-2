import { test, expect } from "@playwright/test";
import { buildGroupedBracket, finalFourKind } from "../src/postseason/groupedBracket.js";
import { placements } from "../src/postseason/bracketModel.js";

const API = "http://localhost:3000/api";
const PODIUM = { 2012: ["OLY", "MAD", "CSK", "BAR"], 2013: ["TEL", "MAD", "BAR", "CSK"], 2014: ["MAD", "OLY", "CSK", "ULK"], 2015: ["CSK", "ULK", "TIV", "BAS"] };
async function load(request, season) {
  const get = async (path) => {
    const response = await request.get(`${API}/seasons/${season}${path}`);
    expect(response.ok(), path).toBe(true);
    return response.json();
  };
  const [{ format }, { standings }, { teams }, { series }, { games }] = await Promise.all([
    get("/format"), get("/phases/TS/standings"), get("/teams"), get("/postseason-series"), get("/games?phase=FF&limit=100"),
  ]);
  return { format, standings, teams, series, games };
}

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

// 2012 stands for the shape; 2013-2015 use the same format.
for (const season of [2012]) {
  test(`${season}: recorded Top 16 qualifiers, every pairing, champion and placement`, async ({ request, page }) => {
    const data = await load(request, season);
    const bracket = buildGroupedBracket(data);
    expect(bracket.playIn).toEqual([]);
    expect(bracket.issues).toEqual([]);
    expect(bracket.connected).toBe(true);
    expect(bracket.playoffs.map((slot) => slot.label)).toEqual(["E1 v F4", "E2 v F3", "F1 v E4", "F2 v E3"]);
    expect(bracket.playoffs.every((slot) => slot.winTarget === 3 && slot.winnerClubCode)).toBe(true);
    const qualifiers = data.standings.filter((row) => row.basic.position <= 4).map((row) => row.clubCode).sort();
    expect(bracket.playoffs.flatMap((slot) => slot.participants.map((side) => side.clubCode)).sort()).toEqual(qualifiers);
    expect(placements(bracket).slice(0, 4).map((row) => row.club.clubCode)).toEqual(PODIUM[season]);
    for (const game of data.games) {
      const slot = bracket.all.find((entry) => entry.series?.games.some((row) => row.gameCode === game.gameCode));
      expect(slot).toBeTruthy();
      expect(slot.participants.map((side) => side.clubCode).sort()).toEqual([game.localTeam.clubCode, game.roadTeam.clubCode].sort());
      expect(slot.winnerClubCode).toBe(game.localScore > game.roadScore ? game.localTeam.clubCode : game.roadTeam.clubCode);
    }
    await page.goto(`/${season}/postseason`);
    await expect(page.getByText(`${bracket.champion.name} are the champions`)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("list", { name: "Stages of the season" })).toContainText("Top 16");
    await expect(page.getByRole("link", { name: "View Top 16 group standings" })).toHaveAttribute("href", `/${season}/standings?phase=TS`);
    for (const slot of bracket.playoffs) {
      const matchup = page.getByRole("group", { name: slot.label, exact: true });
      await expect(matchup).toBeVisible();
      await expect(matchup.locator('[title="Top 16 group place"]')).toHaveCount(2);
    }
    await page.getByRole("group", { name: "E1 v F4", exact: true }).getByRole("button").first().click();
    await expect(page.locator(".scroll-mt-28")).toContainText("Top 16:");
    await expect(page.locator(".scroll-mt-28 a[href*='/games/']").first()).toBeVisible();
    await expect(page.getByRole("list", { name: "How the postseason works" })).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/1 v 8|2 v 7|Play-In|bracket is a projection/);
  });
}

test("leaders never advance, missing draws stay unknown and source order does not create seed mappings", async ({ request }) => {
  const data = await load(request, 2012);
  for (const count of [2, 3]) {
    const series = data.series.map((entry) => entry.phaseCode === "PO" ? { ...entry, clubAWins: count, clubBWins: 0 } : entry);
    const bracket = buildGroupedBracket({ ...data, series, games: [], standings: [...data.standings].reverse() });
    expect(bracket.playoffs.every((slot) => Boolean(slot.winnerClubCode) === (count === 3))).toBe(true);
    expect(bracket.semis.every((slot) => slot.participants.every((side) => !side.clubCode))).toBe(true);
    expect(bracket.champion).toBeNull();
    expect(bracket.connected).toBe(false);
  }
  const reversed = data.series.map((entry) => ({ ...entry, clubA: entry.clubB, clubB: entry.clubA, clubAWins: entry.clubBWins, clubBWins: entry.clubAWins }));
  expect(buildGroupedBracket({ ...data, series: reversed }).champion.clubCode).toBe("OLY");
  const missingRanks = buildGroupedBracket({ ...data, standings: [] });
  expect(missingRanks.playoffs.every((slot) => slot.participants.every((side) => side.seed === null && side.seedLabel === null))).toBe(true);
  expect(missingRanks.playoffs.every((slot) => /^Recorded quarterfinal/.test(slot.label))).toBe(true);
  const unknown = buildGroupedBracket({ ...data, games: data.games.map((game) => ({ ...game, groupName: null })) });
  expect(unknown.champion).toBeNull();
  expect(unknown.connected).toBe(false);
  expect(finalFourKind({ phaseCode: "PO", groupName: "Group CHAMPIONSHIP GAME" })).toBeNull();
  const duplicates = buildGroupedBracket({ ...data, series: [...data.series, data.series.find((entry) => entry.phaseCode === "PO")] });
  expect(duplicates.issues.length).toBeGreaterThan(0);
  const conflicting = structuredClone(data);
  const wrong = conflicting.series.find((entry) => entry.phaseCode === "PO");
  wrong.clubB = conflicting.series.find((entry) => entry.phaseCode === "PO" && entry !== wrong).clubB;
  expect(buildGroupedBracket(conflicting).issues.length).toBeGreaterThan(0);
});
