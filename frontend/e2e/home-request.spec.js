import { Buffer } from "node:buffer";
import http from "node:http";
import { gunzipSync } from "node:zlib";
import { test, expect } from "@playwright/test";
import { HOME, homeFromParts, serveHome, setSchedule } from "./support/home";

// Home opens from one combined answer (GET /seasons/:season/home) and falls back to each widget's own request.
const API = "http://localhost:3000/api";

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

function raw(path, encoding) {
  return new Promise((resolve, reject) => {
    http.get(`${API}${path}`, { headers: { "Accept-Encoding": encoding }, agent: false }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
      response.on("error", reject);
    }).on("error", reject);
  });
}

test.describe("the combined answer", () => {
  // Under way, completed with nothing scheduled, cancelled, and a grouped Top 16.
  for (const season of ["2026", "2025", "2019", "2012"]) {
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

  test("the running API serves identical Home data in gzip and plain JSON", async () => {
    const answers = await Promise.all(["gzip", "identity", "gzip"].map((encoding) => raw("/seasons/2018/home", encoding)));
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
    expect(answers.map((answer) => answer.headers["content-encoding"])).toEqual(["gzip", undefined, "gzip"]);
    for (const answer of [answers[0], answers[2]]) expect(gunzipSync(answer.body).equals(answers[1].body)).toBe(true);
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

const settled = (page) => expect(page.locator("main .skeleton")).toHaveCount(0, { timeout: 30_000 });

async function hold(page, pattern) {
  let release;
  const open = new Promise((resolve) => { release = resolve; });
  await page.route(pattern, async (route) => {
    await open;
    await route.fallback();
  });
  return release;
}

for (const [address, expected] of [
  ["/", ["default", "2026/home", "2026/phases/RS/standings/race"]],
  ["/2026/home", ["", "default", "2026/home", "2026/phases/RS/standings/race"]],
  ["/2025/home", ["", "default", "2025/home", "2025/phases/RS/standings/race"]],
  ["/2019/home", ["", "default", "2019/home", "2019/phases/RS/standings/race"]],
  ["/2012/home", ["", "default", "2012/home", "2012/phases/RS/standings/race", "2012/phases/TS/standings/race"]],
]) {
  test(`${address} opens with ${expected.length} requests, none of them a widget's own`, async ({ page }) => {
    const calls = record(page);
    const release = await hold(page, HOME);
    await page.goto(address);
    // The race and the combined answer start together, and nothing else follows while that answer is open.
    await expect.poll(() => calls.filter((call) => /\/(home|race)$/.test(call)).length).toBe(2);
    await expect(page.locator("#latest-scores .skeleton").first()).toBeVisible();
    release();
    await settled(page);
    await expect(page.locator(".result-row")).toHaveCount(10);
    await expect(page.getByTestId("home-kpi-strip").locator(".team-highlight")).toHaveCount(4);
    await page.waitForLoadState("networkidle");
    expect([...calls].sort()).toEqual([...expected].sort());
  });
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

for (const [section, fallback] of [
  ["teamStats", "team-stats?phase=RS"],
  ["standings", "phases/RS/standings?view=summary"],
  ["rounds", "phases/RS/rounds"],
  ["form", "leaders/form?phase=RS&games=5&view=highlights"],
]) {
  test(`only the missing ${section} section is requested separately`, async ({ page }) => {
    const calls = record(page);
    await serveHome(page, (home) => {
      if (section === "teamStats" || section === "rounds") home[section] = null;
      else delete home[section];
    });
    const response = page.waitForResponse((res) => res.url().endsWith(`/2026/${fallback}`));
    await page.goto("/2026/home");
    expect((await response).ok()).toBe(true);
    await expect(page.getByTestId("home-kpi-strip")).toContainText("League avg");
    await expect(page.getByRole("table", { name: "Hot right now" })).toBeVisible();
    await settled(page);
    await page.waitForLoadState("networkidle");
    expect(calls.sort()).toEqual(["", "default", "2026/home", "2026/phases/RS/standings/race", `2026/${fallback}`].sort());
  });
}

test("a late answer for the season left behind does not reach the one now open", async ({ page }) => {
  const release = await hold(page, /\/seasons\/2026\/home$/);
  await page.goto("/2026/home");
  await expect(page.locator("#latest-scores .skeleton").first()).toBeVisible();
  await page.getByLabel("Selected season").first().selectOption("2025");
  await expect(page).toHaveURL(/\/2025\/home$/);
  const results = page.locator(".result-row");
  await expect(results).toHaveCount(10);
  const late = page.waitForResponse(/\/seasons\/2026\/home$/);
  release();
  await (await late).finished();
  await expect(page.locator("main h1 + p")).toHaveText("The season has finished.");
  for (const link of await results.all()) await expect(link).toHaveAttribute("href", /^\/2025\//);
});

test("Home opened from Overview or returned to asks for no widget's own data", async ({ page }) => {
  await page.goto("/2026/overview");
  await expect(page.getByRole("region", { name: "Season timeline" })).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  const calls = record(page);
  const sections = page.getByRole("navigation", { name: "Sections" });
  await sections.getByRole("link", { name: "Home", exact: true }).click();
  await settled(page);
  await expect(page.locator(".result-row")).toHaveCount(10);
  await page.waitForLoadState("networkidle");
  expect(calls.filter((call) => !call.endsWith("/race"))).toEqual(["2026/home"]);
  // Everything is still fresh on the way back.
  await sections.getByRole("link", { name: "Teams", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Teams" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  calls.length = 0;
  await sections.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.locator(".result-row")).toHaveCount(10);
  await page.waitForLoadState("networkidle");
  expect(calls).toEqual([]);
});

test("a season between stages shows the next stage's round name from the same answer", async ({ page }) => {
  const calls = record(page);
  await serveHome(page, (home) => {
    const games = home.scheduled.games.slice(0, 4).map((game) => ({ ...game, phaseCode: "PO", phaseName: "Playoffs", roundNumber: 41, roundName: "Round 41" }));
    setSchedule(home, games);
    home.rounds.push({ phaseCode: "PO", rounds: [{ key: "PO-41", number: 41, index: 1, name: "Game 1" }] });
  });
  await page.goto("/2026/home");
  await expect(page.locator("main h1")).toHaveText("Playoffs · Game 1");
  await settled(page);
  await page.waitForLoadState("networkidle");
  expect(calls.filter((call) => !/^$|default$|home$|race$/.test(call))).toEqual([]);
});

test("returning to an old Home keeps it on screen while one combined answer refreshes it", async ({ page }) => {
  await page.clock.install();
  await page.goto("/2026/home");
  await expect(page.locator(".result-row")).toHaveCount(10);
  await settled(page);
  await page.waitForLoadState("networkidle");
  // Past the five minutes an answer stays fresh, but away for less than the cache keeps an unused one.
  await page.clock.fastForward("04:00");
  const sections = page.getByRole("navigation", { name: "Sections" });
  await sections.getByRole("link", { name: "Teams", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Teams" })).toBeVisible();
  await page.clock.fastForward("02:00");
  await page.waitForLoadState("networkidle");
  const calls = record(page);
  const release = await hold(page, HOME);
  await sections.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.locator(".result-row")).toHaveCount(10);
  await expect(page.getByTestId("home-kpi-strip")).toContainText("League avg");
  expect(await page.locator("main .skeleton").count()).toBe(0);
  const answer = page.waitForResponse(HOME);
  release();
  await (await answer).finished();
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".result-row")).toHaveCount(10);
  expect(calls.filter((call) => !/^$|default$|race$/.test(call))).toEqual(["2026/home"]);
});
