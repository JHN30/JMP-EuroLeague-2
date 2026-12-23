import { test, expect } from "@playwright/test";
import { buildGroupedBracket, finalFourKind } from "../src/postseason/groupedBracket.js";
import { placements } from "../src/postseason/bracketModel.js";
import { crossGroupQualifiers } from "../src/lib/seasonFormat.js";
import { mockLayoutImages } from "./support/layout";

const API = "http://localhost:3000/api";
// 2002 stands for the shape; 2003 has the same format.
const SEASONS = [2002];
const SIXTH = { 2002: "SIE" };
const PODIUM = { 2002: ["BAR", "TRE", "SIE", "CSK"] };
const SEMIS = { 2002: ["SIE|TRE", "BAR|CSK"] };
const LABELS = { 2002: ["E1", "F1", "G1", "D1"] };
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

for (const season of SEASONS) {
  test.describe(`${season} Top 16 directly to the Final Four`, () => {
    test.beforeEach(async ({ page }) => {
      await mockLayoutImages(page);
    });

    test("recorded group winners play the semifinals, final and third-place game", async ({ request }) => {
      const data = await load(request, season);
      expect(data.format.family).toBe("top16ToFinalFour");
      const bracket = buildGroupedBracket(data);
      expect(bracket.direct).toBe(true);
      expect(bracket.playoffs).toEqual([]);
      expect(bracket.issues).toEqual([]);
      expect(bracket.connected).toBe(true);
      expect(bracket.semis.map((slot) => slot.participants.map((side) => side.clubCode).sort().join("|")).sort()).toEqual([...SEMIS[season]].map((pair) => pair.split("|").sort().join("|")).sort());
      const winners = data.standings.filter((row) => row.basic.position === 1).map((row) => row.clubCode).sort();
      expect(bracket.semis.flatMap((slot) => slot.participants.map((side) => side.clubCode)).sort()).toEqual(winners);
      expect(bracket.semis.flatMap((slot) => slot.participants.map((side) => side.seedLabel)).sort()).toEqual([...LABELS[season]].sort());
      expect(placements(bracket).slice(0, 4).map((row) => row.club.clubCode)).toEqual(PODIUM[season]);
      expect(data.games.map(finalFourKind).sort()).toEqual(["final", "semi", "semi", "third"]);
    });

    test("Postseason has no quarterfinal column and shows the semifinals, final and third place", async ({ request, page }) => {
      const bracket = buildGroupedBracket(await load(request, season));
      await page.goto(`/${season}/postseason`);
      await expect(page.getByText(`${bracket.champion.name} are the champions`)).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("list", { name: "Stages of the season" })).toContainText("the winner of each group reaches the Final Four");
      await expect(page.getByRole("list", { name: "Stages of the season" })).not.toContainText("Playoffs");
      await expect(page.getByRole("link", { name: "View Top 16 group standings" })).toHaveAttribute("href", `/${season}/standings?phase=TS`);
      await expect(page.getByRole("group", { name: "Third place", exact: true })).toBeVisible();
      await expect(page.getByRole("group", { name: "Final", exact: true })).toBeVisible();
      await expect(page.locator('[title="Top 16 group place"]')).toHaveCount(8);
      await page.getByText("How the postseason works", { exact: true }).click();
      await expect(page.locator("main")).toContainText("no quarterfinals");
      await expect(page.locator("main")).not.toContainText(/Best of|best-of|1 v 8|Play-In|Winner of 1 v 8|bracket is a projection/);
    });

    test("Standings name the Final Four, mark the best sixth and Home shows group tables", async ({ request, page }) => {
      const data = await load(request, season);
      expect([...crossGroupQualifiers(data.format, "RS", data.regular)]).toEqual([SIXTH[season]]);
      await page.goto(`/${season}/standings?phase=TS&group=D`);
      await expect(page.locator(".tier-row-postseason")).toHaveText("Final Four places", { timeout: 30_000 });
      await expect(page.getByText("Final Four cutoff", { exact: true })).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/Playoff places|Playoff cutoff/);
      await page.goto(`/${season}/standings?phase=RS&group=A`);
      await expect(page.locator(".tier-row-postseason")).toHaveText("Top 16 places", { timeout: 30_000 });
      await page.goto(`/${season}/standings?phase=RS`);
      await expect(page.locator(".badge", { hasText: "Best 6th" })).toHaveCount(1, { timeout: 30_000 });
      await page.goto(`/${season}/home`);
      await expect(page.getByRole("heading", { name: "Group tables" })).toBeVisible({ timeout: 30_000 });
      await page.goto(`/${season}/overview`);
      await expect(page.getByRole("heading", { name: "Road to the title" })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(/^Defeated /)).toHaveCount(2);
    });
  });
}
