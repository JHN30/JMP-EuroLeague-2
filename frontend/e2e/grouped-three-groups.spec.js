import { test, expect } from "@playwright/test";
import { buildGroupedBracket, finalFourKind } from "../src/postseason/groupedBracket.js";
import { placements } from "../src/postseason/bracketModel.js";
import { crossGroupQualifier, crossGroupQualifiers, tableTiers } from "../src/lib/seasonFormat.js";
import { mockLayoutImages } from "./support/layout";

const API = "http://localhost:3000/api";
// 2004 stands for the shape; 2005-2007 use the same format.
const SEASONS = [2004];
const SIXTH = { 2004: "PES", 2005: "CIB", 2006: "PAR", 2007: "ROM" };
const PODIUM = { 2004: ["TEL", "BAS", "PAN", "CSK"], 2005: ["CSK", "TEL", "BAS", "BAR"], 2006: ["PAN", "CSK", "MAL", "BAS"], 2007: ["CSK", "TEL", "SIE", "BAS"] };
const PAIRS = {
  2004: ["PES|TEL", "CSK|ULK", "IST|PAN", "BAS|TRE"],
  2005: ["BAR|MAD", "OLY|TEL", "CSK|IST", "BAS|PAN"],
  2006: ["BAS|OLY", "CSK|TEL", "DYN|PAN", "BAR|MAL"],
  2007: ["SIE|ULK", "BAS|PAR", "BAR|TEL", "CSK|OLY"],
};
async function load(request, season) {
  const get = async (path) => {
    const response = await request.get(`${API}/seasons/${season}${path}`);
    expect(response.ok(), path).toBe(true);
    return response.json();
  };
  const [{ format }, { standings }, { standings: regular }, { teams }, { series }, { games }] = await Promise.all([
    get("/format"), get("/phases/TS/standings"), get("/phases/RS/standings"), get("/teams"), get("/postseason-series"), get("/games?phase=FF&limit=100"),
  ]);
  return { format, standings, regular, teams, series, games };
}

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

test("group tiers keep places 1-5 and the cross-group place is named only from recorded clubs", () => {
  const stage = (code, qualification, clubs = []) => ({ code, type: "table", qualification, observed: { clubs } });
  const format = { stages: [
    stage("RS", [{ kind: "postseason", positions: [1, 5], within: "group", to: "TS" }, { bestOfPosition: 6, count: 1, to: "TS", criterion: null }]),
    stage("TS", [], ["A6", "B1"]),
  ] };
  expect(tableTiers(format, "RS", "group")).toEqual([{ tier: "postseason", from: 1, to: 5 }]);
  expect(tableTiers(format, "RS")).toBeNull();
  expect(crossGroupQualifier(format, "RS")).toEqual({ position: 6, count: 1, to: "TS" });
  const rows = [
    { clubCode: "A6", basic: { position: 6 } }, { clubCode: "B6", basic: { position: 6 } },
    { clubCode: "B1", basic: { position: 1 } }, { clubCode: "C6", basic: { position: 5 } },
  ];
  expect([...crossGroupQualifiers(format, "RS", rows)]).toEqual(["A6"]);
  format.stages[1].observed.clubs = [];
  expect(crossGroupQualifiers(format, "RS", rows).size).toBe(0);
  expect(crossGroupQualifier({ stages: [stage("RS", [{ kind: "postseason", positions: [1, 4], within: "group", to: "TS" }])] }, "RS")).toBeNull();
});

for (const season of SEASONS) {
  test.describe(`${season} three groups and best-of-three`, () => {
    test.beforeEach(async ({ page }) => {
      await mockLayoutImages(page);
    });

    test("recorded qualifiers, pairs, series, champion and placements form the bracket", async ({ request }) => {
      const data = await load(request, season);
      expect(data.format.family).toBe("top16Bo3Playoffs");
      const bracket = buildGroupedBracket(data);
      expect(bracket.issues).toEqual([]);
      expect(bracket.connected).toBe(true);
      expect(bracket.playoffs.every((slot) => slot.winTarget === 2 && slot.winnerClubCode)).toBe(true);
      expect(bracket.playoffs.every((slot) => slot.series.games.length === 2 || slot.series.games.length === 3)).toBe(true);
      expect(bracket.playoffs.map((slot) => slot.participants.map((side) => side.clubCode).sort().join("|")).sort()).toEqual(PAIRS[season].map((pair) => pair.split("|").sort().join("|")).sort());
      expect(placements(bracket).slice(0, 4).map((row) => row.club.clubCode)).toEqual(PODIUM[season]);
      expect(data.games.map(finalFourKind).sort()).toEqual(["final", "semi", "semi", "third"]);
    });

    test("exactly one sixth-placed club is marked, from the recorded Top 16 field", async ({ request, page }) => {
      const data = await load(request, season);
      const marked = crossGroupQualifiers(data.format, "RS", data.regular);
      expect([...marked]).toEqual([SIXTH[season]]);
      await page.goto(`/${season}/standings?phase=RS`);
      for (const name of ["A", "B", "C"]) {
        const region = page.getByRole("region", { name: `Group ${name}`, exact: true });
        await expect(region.locator("table tbody a[href*='/teams/']")).toHaveCount(8, { timeout: 30_000 });
        await expect(region.locator(".tier-row-postseason")).toHaveText("Top 16 places");
      }
      await expect(page.locator(".badge", { hasText: "Best 6th" })).toHaveCount(1);
      const row = page.locator("tr", { has: page.locator(".badge", { hasText: "Best 6th" }) });
      await expect(row.locator('a[href*="/teams/"]').first()).toBeVisible();
      await expect(page.locator("main")).toContainText("one sixth-placed club also qualified");
      await expect(page.locator('[title="Qualified"]')).toHaveCount(16);
    });
  });
}
