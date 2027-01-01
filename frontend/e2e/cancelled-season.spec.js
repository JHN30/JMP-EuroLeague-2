import { test, expect } from "@playwright/test";

const API = "http://localhost:3000/api";
const get = async (request, path) => {
  const response = await request.get(`${API}/seasons/2019${path}`);
  expect(response.ok(), path).toBe(true);
  return response.json();
};
const context = (page) => page.getByRole("complementary", { name: "Competition context" });
const noOutcome = async (page) => {
  await expect(page.getByRole("heading", { name: "Season cancelled", exact: true })).toBeVisible();
  await expect(page.locator("main")).toContainText("No postseason was played and no champion was named.");
  await expect(page.locator(".bk-grid")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/bracket is a projection|NEXT UP|are the champions|Select a matchup|qualification race|Out of playoff contention/);
  await expect(page.getByRole("list", { name: "Stages of the season" })).toHaveCount(0);
};

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

test("Postseason cancellation needs no standings or series and survives contradictory format rules", async ({ page, request }) => {
  const { format } = await get(request, "/format");
  const calls = [];
  await page.route(/\/api\/seasons\/2019\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/format")) return route.fulfill({ json: { format: { ...format, stages: [{ ...format.stages[0], dataState: "loaded", qualification: [{ positions: [1, 8], within: "table", kind: "direct", to: "PO" }] }] } } });
    calls.push(path);
    return route.fulfill({ status: 500, json: { error: "Bracket inputs unavailable" } });
  });
  await page.goto("/2019/postseason");
  await noOutcome(page);
  expect(calls).toEqual([]);
});

test("standings show suspension positions with no qualification badges or live contention", async ({ page }) => {
  await page.goto("/2019/standings");
  await expect(context(page)).toContainText("positions at suspension");
  await expect(page.locator("main table").first().locator("tbody tr")).toHaveCount(18);
  await expect(page.locator('[title="Qualified"]')).toHaveCount(0);
  await expect(page.getByText("= qualified for the next stage.")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/Direct to playoffs|Playoff cutoff|Out of playoff contention/);
  for (const breakdown of ["streaks", "margins", "aheadBehind"]) {
    await page.getByRole("combobox", { name: "Breakdown", exact: true }).selectOption(breakdown);
    await expect(page.locator("main table").first()).toBeVisible();
    await expect(page.locator("main .loading, main [aria-busy=\"true\"]")).toHaveCount(0);
    await expect(page.locator('[title="Qualified"]')).toHaveCount(0);
  }
  await page.getByRole("tab", { name: "Race", exact: true }).click();
  const slider = page.getByRole("slider", { name: "Round shown in the race" });
  await expect(slider).toHaveAttribute("max", "28");
  await expect(slider).toHaveValue("28");
  await slider.press("Home");
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("1");
  await expect(page.locator("main")).not.toContainText("Most time in contention");
  await slider.press("End");
  await expect(slider).toHaveValue("28");
  await page.getByRole("tab", { name: "Advanced", exact: true }).click();
  await expect(context(page)).toContainText("positions at suspension");
  await expect(page.locator("main table").first()).toBeVisible();
});

test("abandoned fixtures remain archived without tipoff previews or fabricated box scores", async ({ page, request }) => {
  const { game } = await get(request, "/games/253");
  expect(game).toMatchObject({ played: false, gameStatus: "Confirmed", localScore: null, roadScore: null, roundNumber: 29 });
  expect((await get(request, "/games/253/box-score")).playerStats).toEqual([]);
  await page.goto("/2019/games?round=29");
  await expect(context(page)).toContainText("Season cancelled");
  await expect(page.locator(".fixture-card")).toHaveCount(9);
  await expect(page.locator(".fixture-card").first()).toContainText("Not played");
  await expect(page.locator(".fixture-card .fixture-time")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/Preview|final regular-season record/);
  await page.goto("/2019/games/253");
  await expect(page.getByText("Not played", { exact: true })).toBeVisible();
  await expect(page.locator("main")).toContainText("Originally scheduled:");
  // A cancelled fixture has only its Overview tab, which says why there is nothing else.
  await expect(page.getByRole("tablist", { name: "Game detail" }).getByRole("tab")).toHaveText(["Overview"]);
  await expect(page.locator("main")).toContainText("No result or performance statistics were recorded.");
  await expect(page.locator("main")).not.toContainText("until this game is played");
  await expect(page.locator("main table")).toHaveCount(0);
  await page.goto("/2019/games/1");
  await expect(context(page)).toContainText("Played performances remain");
  await page.getByRole("tab", { name: "Box score", exact: true }).click();
  await expect(page.locator("main table").first()).toBeVisible();
});
