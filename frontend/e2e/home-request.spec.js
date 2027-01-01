import { test, expect } from "@playwright/test";
import { HOME, homeFromParts } from "./support/home";

// Home opens from one combined answer (GET /seasons/:season/home) and falls back to each widget's own request.
const API = "http://localhost:3000/api";

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

test.describe("the combined answer", () => {
  // Under way and a grouped Top 16.
  for (const season of ["2026", "2012"]) {
    test(`${season} matches the separate routes`, async ({ request }) => {
      const get = async (path) => {
        const response = await request.get(`${API}/seasons/${season}${path}`);
        expect(response.status(), path).toBe(200);
        return response.json();
      };
      const home = await get("/home");
      expect(home).toEqual(await homeFromParts(get));
      expect(await (await request.get(`${API}/seasons/E${season}/home`)).json()).toEqual(home);
    });
  }

  test("refuses a season or parameter it does not take", async ({ request }) => {
    for (const [path, status, code] of [
      ["1999/home", 400, "INVALID_SEASON"], ["2026/home?limit=5", 400, "INVALID_QUERY"],
      ["2026/home/", 404, "ROUTE_NOT_FOUND"], ["2026/HOME", 404, "ROUTE_NOT_FOUND"],
    ]) {
      const response = await request.get(`${API}/seasons/${path}`);
      expect(response.status(), path).toBe(status);
      expect((await response.json()).error.code, path).toBe(code);
    }
  });
});

// The page's API requests, without the season's prefix.
function record(page) {
  const calls = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/seasons")) calls.push(url.pathname.replace(/^\/api\/seasons\/?/, "") + url.search);
  });
  return calls;
}

test("a failed combined answer is asked for once, and one widget's failure is retried alone", async ({ page }) => {
  const calls = record(page);
  await page.route(HOME, (route) => route.fulfill({ status: 503, json: {} }));
  const stats = /\/team-stats\?/;
  await page.route(stats, (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto("/2026/home");
  // The other widgets are not held up by the failed one's retries.
  await expect(page.locator(".result-row")).toHaveCount(10);
  await expect(page.getByRole("table", { name: "Hot right now" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Round in review" })).toBeVisible();
  const teams = page.getByTestId("home-kpi-strip");
  await expect(teams.getByRole("alert")).toContainText("Could not load scoring averages", { timeout: 15_000 });
  await page.unroute(stats);
  const before = calls.length;
  await teams.getByRole("button", { name: "Retry" }).click();
  await expect(teams.locator(".team-highlight")).toHaveCount(4);
  await expect(page.locator(".result-row")).toHaveCount(10);
  expect(calls.slice(before)).toEqual(["2026/team-stats?phase=RS"]);
  expect(calls.filter((call) => call.endsWith("/home"))).toHaveLength(1);
});
