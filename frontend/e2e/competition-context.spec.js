import { test, expect } from "@playwright/test";

const API = "http://localhost:3000/api";
const get = async (request, season, path) => {
  const response = await request.get(`${API}/seasons/${season}${path}`);
  expect(response.ok(), path).toBe(true);
  return response.json();
};
const context = (page) => page.getByRole("complementary", { name: "Competition context" });

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

test("PAN final standings explain the deduction, earlier race snapshots do not", async ({ page, request }) => {
  const { standings } = await get(request, "2022", "/phases/RS/standings");
  expect(standings.find((row) => row.clubCode === "PAN").basic).toMatchObject({ position: 17, gamesPlayed: 34, gamesWon: 9, gamesLost: 23 });
  const { games } = await get(request, "2022", "/teams/PAN/games?limit=100&order=asc");
  const rs = games.filter((game) => game.phaseCode === "RS" && game.played);
  expect(rs).toHaveLength(34);
  expect(rs.filter((game) => game.localTeam.clubCode === "PAN" ? game.localScore > game.roadScore : game.roadScore > game.localScore)).toHaveLength(11);
  await page.goto("/2022/standings");
  await expect(context(page)).toContainText("two wins deducted");
  await expect(context(page)).toContainText("9-23");
  await expect(context(page)).toContainText("11-23");
  const row = page.locator("main tbody tr", { has: page.getByRole("link", { name: "Panathinaikos Athens team page", exact: true }) }).first();
  await expect(row).toContainText("9");
  await page.getByRole("tab", { name: "Race", exact: true }).click();
  const round = page.getByRole("slider", { name: "Round shown in the race" });
  await expect(round).toHaveValue("34");
  await expect(context(page)).toContainText("two wins deducted");
  await round.press("ArrowLeft");
  await expect(round).toHaveValue("33");
  await expect(context(page)).toHaveCount(0);
  await round.press("End");
  await expect(context(page)).toContainText("two wins deducted");
});

test("game 313 keeps its 80-95 result, statistics and recorded ending, with a contextual note", async ({ page, request }) => {
  const { game } = await get(request, "2022", "/games/313");
  expect(game).toMatchObject({ played: true, gameStatus: "Confirmed", localScore: 80, roadScore: 95, phaseCode: "PO", roundNumber: 36 });
  const box = await get(request, "2022", "/games/313/box-score");
  expect(box.playerStats).toHaveLength(24);
  const { events } = await get(request, "2022", "/games/313/play-by-play");
  expect(events.some((event) => event.periodNumber === 4 && event.markerTime === "01:40" && event.playType === "BF")).toBe(true);
  expect(events.at(-1).playType).toBe("EG");
  await page.goto("/2022/games/313");
  await expect(context(page)).toContainText("1:40 remaining");
  await expect(context(page)).toContainText("80-95");
  await page.getByRole("tab", { name: "Box score", exact: true }).click();
  await expect(page.locator("main table").first()).toBeVisible();
  await page.getByRole("tab", { name: "Play-by-play", exact: true }).click();
  await page.getByRole("combobox", { name: "Period", exact: true }).selectOption("4");
  await page.getByRole("combobox", { name: "Event type", exact: true }).selectOption("all");
  await expect(page.getByText(/^End game$/i)).toBeVisible();
  await page.goto("/2022/postseason");
  await page.getByRole("group", { name: "3 v 6", exact: true }).getByRole("button").first().click();
  const second = page.locator(".scroll-mt-28 li", { has: page.locator('a[href="/2022/games/313"]') });
  await expect(second).toContainText("Game 2");
  await expect(second).toContainText("80-95");
  await expect(second.getByRole("complementary")).toContainText("1:40 remaining");
});
