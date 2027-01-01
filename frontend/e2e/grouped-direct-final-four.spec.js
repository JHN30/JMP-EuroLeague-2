import { test, expect } from "@playwright/test";
import { buildGroupedBracket } from "../src/postseason/groupedBracket.js";
import { mockLayoutImages } from "./support/layout";

const API = "http://localhost:3000/api";
// 2002 stands for the shape; 2003 has the same format.
const SEASONS = [2002];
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
  });
}
