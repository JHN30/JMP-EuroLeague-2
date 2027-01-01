import { test, expect } from "@playwright/test";
import { buildEliminationBracket, eliminationStageOf } from "../src/postseason/eliminationBracket.js";
import { placements } from "../src/postseason/bracketModel.js";
import { mockLayoutImages } from "./support/layout";

const API = "http://localhost:3000/api";
const SEASON = 2000;
const OUTCOMES = [
  ["r16", ["FOR", 2, "CIB", 0], ["MAD", 2, "BUD", 0], ["VIR", 2, "EST", 0], ["LJU", 2, "PAO", 1], ["OLY", 2, "VER", 0], ["BAS", 2, "PER", 0], ["TRE", 2, "BAR", 0], ["AEK", 2, "ZAL", 0]],
  ["qf", ["FOR", 2, "MAD", 1], ["VIR", 2, "LJU", 0], ["BAS", 2, "OLY", 0], ["AEK", 2, "TRE", 1]],
  ["sf", ["VIR", 3, "FOR", 0], ["BAS", 3, "AEK", 0]],
  ["final", ["VIR", 3, "BAS", 2]],
];
const STAGE_GAMES = { r16: 17, qf: 10, sf: 6, final: 5 };

async function load(request) {
  const get = async (path) => {
    const response = await request.get(`${API}/seasons/${SEASON}${path}`);
    expect(response.ok(), path).toBe(true);
    return response.json();
  };
  const [{ format }, { series }, { games }, { teams }] = await Promise.all([get("/format"), get("/postseason-series"), get("/games?phase=PO&limit=100"), get("/teams")]);
  return { format, series, games, teams };
}

// What a tie recorded: the winner's wins first.
const result = (slot) => {
  const winner = slot.winnerClubCode;
  const [a, b] = slot.participants;
  const wins = (side) => (slot.series.clubA.clubCode === side.clubCode ? slot.series.clubAWins : slot.series.clubBWins);
  const other = a.clubCode === winner ? b : a;
  return [winner, wins(a.clubCode === winner ? a : b), other.clubCode, wins(other)];
};

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

test.describe("E2000 elimination bracket", () => {
  test("eight, four, two and one ties with the recorded series, connected to the champion", async ({ request }) => {
    const data = await load(request);
    expect(data.format.family).toBe("eliminationSeries");
    for (const [id, count] of Object.entries(STAGE_GAMES)) expect(data.games.filter((game) => ["r16", "qf", "sf", "final"][eliminationStageOf(game.groupName)] === id)).toHaveLength(count);
    const bracket = buildEliminationBracket(data);
    expect(bracket.issues).toEqual([]);
    expect(bracket.connected).toBe(true);
    expect(bracket.rounds.map((round) => round.slots.length)).toEqual([8, 4, 2, 1]);
    expect(bracket.rounds.map((round) => round.winTarget)).toEqual([2, 2, 3, 3]);
    for (const [id, ...ties] of OUTCOMES) {
      const round = bracket.rounds.find((entry) => entry.id === id);
      expect(round.slots.map(result).map((row) => row.join("|")).sort()).toEqual(ties.map((row) => row.join("|")).sort());
    }
    expect(bracket.champion.clubCode).toBe("VIR");
    expect(bracket.final.participants.map((side) => side.clubCode).sort()).toEqual(["BAS", "VIR"]);
    // The two ties feeding a later tie are drawn next to it.
    for (let index = 1; index < bracket.rounds.length; index += 1) {
      bracket.rounds[index].slots.forEach((slot, position) => expect(slot.sourceSlotIds).toEqual(bracket.rounds[index - 1].slots.slice(2 * position, 2 * position + 2).map((earlier) => earlier.id)));
    }
    expect(placements(bracket).map((row) => `${row.label}:${row.club.clubCode}`)).toEqual(["Champion:VIR", "Runner-up:BAS"]);
  });
});

test.describe("E2000 Postseason page", () => {
  test.beforeEach(async ({ page }) => {
    await mockLayoutImages(page);
  });

  test("shows every series with its wins, the champion and no modern-format wording", async ({ page }) => {
    await page.goto(`/${SEASON}/postseason`);
    await expect(page.getByText("Kinder Virtus Bologna are the champions")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("list", { name: "Stages of the season" })).toContainText("Round of 16");
    await expect(page.getByRole("list", { name: "Stages of the season" })).not.toContainText(/Final Four|Top 16|Playoffs/);
    await expect(page.getByText(/Won the final series against Tau Ceramica Vitoria-Gasteiz 3-2/)).toBeVisible();
    await expect(page.locator('main [role="group"]').filter({ hasText: /Best of [35]/ })).toHaveCount(15);
    await expect(page.getByRole("group", { name: "Final", exact: true })).toContainText("3");
    await expect(page.getByRole("group", { name: "Semifinal 1", exact: true })).toBeVisible();
    await page.getByText("How the postseason works", { exact: true }).click();
    await expect(page.locator("main")).toContainText("There is no Top 16 or Final Four and no third-place game");
    await expect(page.locator("main")).not.toContainText(/1 v 8|One game|Winner of|projection|Play-In|Third place|Fourth place/);
  });
});
