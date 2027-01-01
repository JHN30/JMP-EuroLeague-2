import { test, expect } from "@playwright/test";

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
  await expect(page.getByText(/15 eligible clubs remained, with 28 counted/)).toBeVisible({ timeout: 30_000 });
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
  const snapshot = page.getByRole("region", { name: "Phase snapshot" });
  await expect(snapshot).toContainText("Remaining 0", { timeout: 30_000 });
  await expect(snapshot).toContainText("Played 28");
  await expect(snapshot).toContainText(/Standing\s*1st/);
  await page.goto("/2021/teams/CSK?phase=RS");
  await expect(context(page)).toContainText("This club was withdrawn on 2022-03-22");
  await expect(context(page)).toContainText("archived games and performances remain accessible");
});
