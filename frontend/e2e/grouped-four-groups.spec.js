import { test, expect } from "@playwright/test";
import { buildGroupedBracket } from "../src/postseason/groupedBracket.js";
import { placements } from "../src/postseason/bracketModel.js";
import { mockLayoutImages } from "./support/layout";

const API = "http://localhost:3000/api";
// 2008 stands for the shape; 2009-2011 use the same format.
const SEASONS = [2008];
const LABELS = ["E1 v F2", "F1 v E2", "G1 v H2", "H1 v G2"];
const PODIUM = { 2008: ["PAN", "CSK", "BAR", "OLY"] };
const PAIRS = { 2008: ["MAD|OLY", "BAR|BAS", "PAN|SIE", "CSK|PAR"] };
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

for (const season of SEASONS) {
  test.describe(`${season} four Top 16 groups`, () => {
    test.beforeEach(async ({ page }) => {
      await mockLayoutImages(page);
    });

    test("recorded qualifiers, pairs, champion and placements form the bracket", async ({ request }) => {
      const data = await load(request, season);
      expect(data.format.family).toBe("top16Bo5Playoffs");
      const bracket = buildGroupedBracket(data);
      expect(bracket.issues).toEqual([]);
      expect(bracket.connected).toBe(true);
      expect(bracket.playoffs.map((slot) => slot.label)).toEqual(LABELS);
      expect(bracket.playoffs.every((slot) => slot.winTarget === 3 && slot.winnerClubCode)).toBe(true);
      expect(bracket.playoffs.map((slot) => slot.participants.map((side) => side.clubCode).sort().join("|")).sort()).toEqual([...PAIRS[season]].map((pair) => pair.split("|").sort().join("|")).sort());
      const qualifiers = data.standings.filter((row) => row.basic.position <= 2).map((row) => row.clubCode).sort();
      expect(bracket.playoffs.flatMap((slot) => slot.participants.map((side) => side.clubCode)).sort()).toEqual(qualifiers);
      expect(placements(bracket).slice(0, 4).map((row) => row.club.clubCode)).toEqual(PODIUM[season]);
      for (const game of data.games) {
        const slot = bracket.all.find((entry) => entry.series?.games.some((row) => row.gameCode === game.gameCode));
        expect(slot).toBeTruthy();
        expect(slot.winnerClubCode).toBe(game.localScore > game.roadScore ? game.localTeam.clubCode : game.roadTeam.clubCode);
      }
    });

    test("Standings, Home and Games show four Top 16 groups of four", async ({ request, page }) => {
      const { standings } = await load(request, season);
      expect([...new Set(standings.map((row) => row.groupName))]).toEqual(["E", "F", "G", "H"]);
      await page.goto(`/${season}/standings?phase=TS`);
      for (const name of ["E", "F", "G", "H"]) {
        const region = page.getByRole("region", { name: `Group ${name}`, exact: true });
        await expect(region.locator("table tbody a[href*='/teams/']")).toHaveCount(4, { timeout: 30_000 });
        await expect(region.locator('[title="Qualified"]')).toHaveCount(2);
      }
      await page.goto(`/${season}/home`);
      const panel = page.locator("section", { has: page.getByRole("heading", { name: "Group tables" }) });
      await expect(panel).toBeVisible({ timeout: 30_000 });
      for (const name of ["E", "F", "G", "H"]) await expect(panel.getByRole("region", { name: `Group ${name}`, exact: true }).getByRole("listitem")).toHaveCount(4);
      await page.goto(`/${season}/games?phase=TS&round=11`);
      const cards = page.locator("a.fixture-card");
      await expect(cards).toHaveCount(8, { timeout: 30_000 });
      await page.getByLabel("Group", { exact: true }).selectOption("G");
      await expect(cards).toHaveCount(2);
      await expect(cards.filter({ hasText: "Group G" })).toHaveCount(2);
    });
  });
}
