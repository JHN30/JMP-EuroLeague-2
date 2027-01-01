import { test, expect } from "@playwright/test";
import { buildGroupedBracket, finalFourKind } from "../src/postseason/groupedBracket.js";
import { placements } from "../src/postseason/bracketModel.js";
import { mockLayoutImages } from "./support/layout";

const API = "http://localhost:3000/api";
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

test.describe("E2001 thirty-two clubs", () => {
  test.beforeEach(async ({ page }) => {
    await mockLayoutImages(page);
  });

  test("recorded group winners play two semifinals and a final, with no third place", async ({ request }) => {
    const data = await load(request, 2001);
    expect(data.format.plannedClubs).toBe(32);
    expect(data.format.stages.find((stage) => stage.code === "FF").thirdPlaceGame).toBe(false);
    const bracket = buildGroupedBracket(data);
    expect(bracket.direct).toBe(true);
    expect(bracket.issues).toEqual([]);
    expect(bracket.connected).toBe(true);
    expect(bracket.third).toBeNull();
    expect(bracket.semis.map((slot) => slot.participants.map((side) => side.clubCode).sort().join("|")).sort()).toEqual(["PAN|TEL", "TRE|VIR"]);
    expect(bracket.champion.clubCode).toBe("PAN");
    const rows = placements(bracket);
    expect(rows.map((row) => `${row.club.clubCode}:${row.label}`)).toEqual(["PAN:Champion", "VIR:Runner-up", "TRE:Final Four", "TEL:Final Four"]);
    expect(rows.some((row) => /Third|Fourth/.test(row.label))).toBe(false);
    expect(data.games.map(finalFourKind).sort()).toEqual(["final", "semi", "semi"]);
  });

  test("the forfeit reads as a recorded 2-0 forfeit", async ({ page }) => {
    await page.goto("/2001/games/264");
    await expect(page.getByText("Forfeit", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Recorded forfeit, awarded 2-0/)).toBeVisible();
    await expect(page.getByText("Period scores were not recorded: this game was a forfeit.")).toBeVisible();
    await page.goto("/2001/standings?phase=TS");
    await expect(page.getByText(/This stage includes a recorded forfeit/)).toBeVisible({ timeout: 30_000 });
    await page.goto("/2001/standings?phase=RS");
    await expect(page.getByRole("heading", { name: "Group A" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/recorded forfeit/)).toHaveCount(0);
  });
});

// The source's totals for a club that played a forfeit cover only the real games (5), while the standings count six; the pages flag it.
for (const [season, forfeitClubs, names, other, score] of [[2001, ["TEL", "ULK"], ["Maccabi Elite", "Ulker"], "PAN", "2-0"]]) {
  test(`${season}: clubs of the forfeit get a games-played flag beside their team totals`, async ({ page, request }) => {
    await mockLayoutImages(page);
    const { teams } = await (await request.get(`${API}/seasons/${season}/team-stats?phase=TS`)).json();
    expect(teams.filter((team) => team.own.points === null)).toEqual([]);
    expect(teams.filter((team) => Number(team.gamesPlayed) === 5).map((team) => team.clubCode).sort()).toEqual([...forfeitClubs].sort());
    const note = (text) => page.getByRole("note").filter({ hasText: text });
    await page.goto(`/${season}/teams/${forfeitClubs[0]}?phase=TS`);
    await expect(note(/Totals cover 5 games\./).first()).toBeVisible({ timeout: 30_000 });
    await expect(note(/Totals cover 5 games\./).first()).toContainText(`The forfeit against ${names[1]} (${score}) counts in the standings only.`);
    await expect(page.getByRole("note").filter({ hasText: /unavailable/ })).toHaveCount(0);
    await page.goto(`/${season}/teams/${other}?phase=TS`);
    await expect(page.getByRole("region", { name: "Phase snapshot" })).toContainText(/Group\s*\d+\w+ in Group [A-Z]/, { timeout: 30_000 });
    await expect(page.getByRole("note")).toHaveCount(0);
    await page.goto(`/${season}/teams/${forfeitClubs[0]}?phase=RS`);
    await expect(page.getByText(/Played|PLAYED/).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("note")).toHaveCount(0);
    await page.goto(`/${season}/leaders?scope=teams&phase=TS`);
    await expect(note(/cover 5 games each/)).toContainText(names[0], { timeout: 30_000 });
    await expect(note(/cover 5 games each/)).toContainText(names[1]);
    await page.goto(`/${season}/leaders?scope=teams&phase=RS`);
    await expect(page.getByText("SCORING").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("note")).toHaveCount(0);
    await page.goto(`/${season}/compare?teamA=${forfeitClubs[0]}&teamB=${other}&phase=TS`);
    await page.getByRole("tab", { name: "Statistics" }).click();
    await expect(note(/Totals cover 5 games\./)).toContainText(names[1], { timeout: 30_000 });
    await expect(note(/Totals cover 5 games\./)).toHaveCount(1);
  });
}
