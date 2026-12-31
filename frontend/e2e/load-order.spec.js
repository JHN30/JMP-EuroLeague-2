import { EventEmitter } from "node:events";
import { test, expect } from "@playwright/test";

// Which requests a cold visit starts while an earlier one is still open. Each test holds one response, reads what else has
// started, then lets it go and checks the page and that nothing was asked for twice.

const API = "http://localhost:3000/api";
const CATALOG = /\/api\/seasons(?:\/default)?$/;
const PAGE_MODULE = /\/src\/[a-z]+\/((?:\w+Page)|Dashboard)\.jsx$/;

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

// Records the page's requests: the season calls ("players/003733/games", under the season) and the page modules. An aborted call
// is taken off again: in development Strict Mode's first mount starts and aborts a query that takes the signal.
function record(page) {
  const requests = new Map();
  const modules = [];
  const live = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") return;
    const url = new URL(request.url());
    const season = url.pathname.match(/\/api\/seasons\/\d{4}\/(.+)$/);
    if (season) requests.set(request, season[1]);
    if (url.pathname.includes("/api/live/")) live.push(url.pathname);
    const module = url.pathname.match(PAGE_MODULE);
    if (module && !modules.includes(module[1])) modules.push(module[1]);
  });
  page.on("requestfailed", (request) => {
    if (request.failure()?.errorText === "net::ERR_ABORTED") requests.delete(request);
  });
  return {
    modules, live,
    get calls() { return [...requests.values()]; },
    clearCalls() { requests.clear(); },
    under(prefix) { return this.calls.filter((call) => call.startsWith(prefix)).map((call) => call.slice(prefix.length)).sort(); },
    count(path) { return this.calls.filter((call) => call === path).length; },
  };
}

test("a late abort cannot erase a call from the next measurement", () => {
  const page = new EventEmitter();
  const seen = record(page);
  const request = (path) => ({
    method: () => "GET",
    url: () => `${API}/seasons/2025/${path}`,
    failure: () => ({ errorText: "net::ERR_ABORTED" }),
  });
  const old = request("games/4/shots");
  page.emit("request", old);
  seen.clearCalls();
  page.emit("request", request("phases"));
  page.emit("request", request("games/4/shots"));
  page.emit("requestfailed", old);
  expect(seen.calls).toEqual(["phases", "games/4/shots"]);
});

async function hold(page, pattern) {
  let release;
  const open = new Promise((resolve) => { release = resolve; });
  await page.route(pattern, async (route) => {
    await open;
    await route.fallback();
  });
  return release;
}

const path = (tail) => new RegExp(`/api/seasons/\\d{4}/${tail}(?:\\?.*)?$`);

test.describe("page code", () => {
  for (const [address, module] of [
    ["/", "Dashboard"],
    ["/2025", "Dashboard"],
    ["/2025/standings/?mode=race", "StandingsPage"],
    ["/2025/players", "PlayersPage"],
    ["/2025/players/alberto-abalde-003733", "PlayerPage"],
    ["/E2025/teams/OLY", "TeamPage"],
    ["/2025/%74eams/OLY", "TeamPage"],
    ["/2025/games/1#top", "GameDetailPage"],
    ["/2025/statistics", "LeadersPage"],
    ["/2025/comparisons/head-to-head", "HeadToHeadPage"],
    ["/2025/playoffs", "PostseasonPage"],
  ]) {
    test(`${address} loads only ${module} while the season catalog is open`, async ({ page }) => {
      const seen = record(page);
      const release = await hold(page, CATALOG);
      await page.goto(address);
      await expect(page.getByLabel("Loading seasons")).toBeAttached();
      await expect.poll(() => seen.modules).toEqual([module]);
      expect(seen.calls).toEqual([]);
      release();
      await expect(page.locator("main h1").first()).toBeVisible({ timeout: 30_000 });
      expect(seen.modules).toEqual([module]);
    });
  }

  test("addresses outside the season pages start no page code", async ({ page }) => {
    const seen = record(page);
    await page.goto("/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(seen.modules).toEqual([]);
    const release = await hold(page, CATALOG);
    for (const address of [
      "/2025/nothing", "/2025/standings/extra", "/unknown/standings",
      "/2025//games/1", "/2025/players//003733", "/2025/compare%2Fhead-to-head",
    ]) {
      await page.goto(address);
      await expect(page.getByLabel("Loading seasons").or(page.getByRole("heading", { level: 1 }))).toBeAttached();
      expect(seen.modules, address).toEqual([]);
    }
    release();
  });

  test("a failed catalog asks for no page data and its retry opens the page", async ({ page }) => {
    await page.clock.install();
    const seen = record(page);
    let failing = true;
    await page.route(CATALOG, (route) => failing ? route.fulfill({ status: 503, json: {} }) : route.fallback());
    await page.goto("/2025/teams");
    const retry = page.getByRole("button", { name: /retry|try again/i });
    await expect.poll(async () => {
      await page.clock.fastForward(1000);
      return retry.isVisible();
    }, { timeout: 15_000 }).toBe(true);
    expect(seen.calls).toEqual([]);
    failing = false;
    await retry.click();
    await expect(page.locator('main a[href*="/teams/"]').first()).toBeVisible({ timeout: 15_000 });
  });
});

// Advance past each retry delay separately so the browser can deliver the request events between attempts.
async function advanceRetries(page) {
  for (let step = 0; step < 8; step += 1) {
    await page.clock.fastForward(1000);
    await page.evaluate(() => new Promise((resolve) => queueMicrotask(resolve)));
  }
}

const PROFILES = [
  { name: "player", address: "/2025/players/003733", root: "players/003733", early: ["games", "registrations"],
    canonical: "/2025/players/alberto-abalde-003733", dependent: "season-stats" },
  { name: "team", address: "/2025/teams/OLY", root: "teams/OLY", early: ["games"],
    canonical: "/2025/teams/olympiacos-piraeus-oly", dependent: "phases/RS/standings" },
];

for (const { name, address, root, early, canonical, dependent } of PROFILES) {
  test(`${name}: phases and independent reads start with the identity`, async ({ page }) => {
    const seen = record(page);
    const release = await hold(page, path(root));
    const phases = page.waitForResponse(path("phases"));
    await page.goto(`${address}?phase=XYZ`);
    await expect.poll(() => seen.under(`${root}/`)).toEqual(early);
    await (await phases).finished();
    expect(seen.count(dependent)).toBe(0);
    await expect(page).toHaveURL(`${address}?phase=XYZ`);
    release();
    await expect(page).toHaveURL(`${canonical}?phase=RS`);
    await expect(page.getByText(/Phase XYZ is unavailable/)).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect.poll(() => seen.count(dependent)).toBeGreaterThan(0);
    for (const read of ["phases", root, ...early.map((tail) => `${root}/${tail}`)]) expect(seen.count(read), read).toBe(1);
  });

  test(`${name}: an identity that arrives before the phases keeps the address and phase notice`, async ({ page }) => {
    const seen = record(page);
    const release = await hold(page, path("phases"));
    await page.goto(`${address}?phase=XYZ`);
    await expect(page).toHaveURL(`${canonical}?phase=XYZ`);
    expect(seen.count(dependent)).toBe(0);
    release();
    await expect(page).toHaveURL(`${canonical}?phase=RS`);
    await expect(page.getByText(/Phase XYZ is unavailable/)).toBeVisible();
  });

  test(`${name}: an unknown or malformed key is not asked for again`, async ({ page }) => {
    await page.clock.install();
    const seen = record(page);
    const list = root.split("/")[0];
    await page.goto(`/2025/${list}/ZZZ999?phase=XYZ`);
    await expect(page.getByText(/not found\./)).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => seen.under(`${list}/ZZZ999/`)).toEqual(early);
    await advanceRetries(page);
    expect(seen.under(`${list}/ZZZ999/`)).toEqual(early);
    await expect(page).toHaveURL(`/2025/${list}/ZZZ999?phase=XYZ`);
    await expect(page.locator(`main a[href="/2025/${list}"]`).first()).toBeAttached();

    for (const key of ["a_b", "a".repeat(129)]) {
      seen.clearCalls();
      await page.goto(`/2025/${list}/${key}`);
      await expect(page.getByText(`Could not load this ${name}.`)).toBeVisible({ timeout: 15_000 });
      await advanceRetries(page);
      expect(seen.under(`${list}/`)).toEqual([key.toUpperCase()]);
      expect(seen.count("phases")).toBe(0);
    }
  });

  test(`${name}: a 128-character key starts child reads but a 400 stops retries`, async ({ page }) => {
    await page.clock.install();
    const seen = record(page);
    const key = "A".repeat(128);
    const list = root.split("/")[0];
    const prefix = `${list}/${key}/`;
    await page.route(path(`${prefix}.*`), (route) => route.fulfill({ status: 400, json: {} }));
    const children = early.map((tail) => page.waitForResponse(path(prefix + tail)));
    await page.goto(`/2025/${list}/some-name-${key}`);
    await Promise.all(children.map(async (response) => (await response).finished()));
    await expect(page.getByText(/not found\./)).toBeVisible({ timeout: 15_000 });
    await advanceRetries(page);
    expect(seen.under(prefix)).toEqual(early);
    expect(seen.count("phases")).toBe(1);
  });
}

test("player: a tab without games leaves the game log alone", async ({ page }) => {
  const seen = record(page);
  const release = await hold(page, path("players/003733"));
  await page.goto("/2025/players/003733?tab=seasons");
  await expect.poll(() => seen.under("players/003733/")).toEqual(["registrations"]);
  release();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(seen.count("players/003733/games")).toBe(0);
});

test("player: retrying a failed identity also repeats the reads that failed with it", async ({ page }) => {
  await page.clock.install();
  const seen = record(page);
  let failing = true;
  await page.route(path("players/003733(?:/registrations)?"), (route) => failing ? route.fulfill({ status: 503, json: {} }) : route.fallback());
  await page.goto("/2025/players/003733");
  await expect(page.getByText("Could not load this player.")).toBeVisible();
  await expect.poll(async () => {
    await page.clock.fastForward(1000);
    return seen.count("players/003733/registrations");
  }, { timeout: 15_000 }).toBe(4);
  failing = false;
  await page.getByRole("button", { name: /retry|try again/i }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect.poll(() => seen.count("players/003733/registrations")).toBe(5);
});

const EXTRAS = /^(?:advanced\/|phases\/\w+\/(?:results|rounds|standings\/race)$)/;
const extras = (seen) => seen.calls.filter((call) => EXTRAS.test(call)).sort();
const officialTable = (phase = "RS") => path(`phases/${phase}/standings`);

test.describe("standings", () => {
  for (const [query, expected] of [
    ["", ["advanced/standings", "phases/RS/results", "phases/RS/standings/race"]],
    ["?view=flow", ["advanced/game-flow", "advanced/standings", "phases/RS/results", "phases/RS/standings/race"]],
    ["?mode=advanced&scope=all&round=3", ["advanced/standings"]],
    ["?mode=race", ["phases/RS/standings/race"]],
  ]) {
    test(`"${query}" starts its own requests with the official table`, async ({ page }) => {
      const seen = record(page);
      const release = await hold(page, officialTable());
      const advanced = query.includes("advanced") ? page.waitForRequest(/advanced\/standings\?scope=all&round=3$/) : null;
      await page.goto(`/2025/standings${query}`);
      await expect.poll(() => extras(seen)).toEqual(expected);
      await advanced;
      await expect(page.locator("main table")).toHaveCount(0);
      release();
      await expect(page.locator("main table").first()).toBeVisible();
      expect(extras(seen)).toEqual(expected);
    });
  }

  test("a grouped stage requests its rounds with the table, or after the rows without the format", async ({ page }) => {
    const seen = record(page);
    const release = await hold(page, officialTable("TS"));
    await page.goto("/2012/standings?phase=TS&group=E");
    await expect.poll(() => extras(seen)).toContain("phases/TS/rounds");
    await expect(page).toHaveURL(/group=E$/);
    release();
    await expect(page.getByRole("region", { name: "Group E", exact: true })).toBeVisible();
    expect(seen.count("phases/TS/rounds")).toBe(1);

    await page.unrouteAll({ behavior: "wait" });
    seen.clearCalls();
    await page.route(path("format"), (route) => route.fulfill({ status: 503, json: {} }));
    const releaseAgain = await hold(page, officialTable("TS"));
    await page.reload();
    await expect.poll(() => extras(seen)).toContain("phases/TS/results");
    expect(seen.count("phases/TS/rounds")).toBe(0);
    releaseAgain();
    await expect.poll(() => seen.count("phases/TS/rounds")).toBe(1);
  });

  test("a knockout stage asks for no table extras, also when it replaces an unfinished table", async ({ page }) => {
    const seen = record(page);
    await page.goto("/2025/standings?phase=PO");
    await expect(page.getByText(/This phase is a knockout/)).toBeVisible();
    expect(extras(seen)).toEqual([]);

    const release = await hold(page, officialTable());
    await page.goto("/2025/standings");
    await page.getByRole("tab", { name: "Playoffs", exact: true }).click();
    await expect(page.getByText(/This phase is a knockout/)).toBeVisible();
    const late = page.waitForResponse(officialTable());
    release();
    await (await late).finished();
    await expect(page.getByText(/This phase is a knockout/)).toBeVisible();
    await expect(page).toHaveURL(/phase=PO$/);
    expect(extras(seen).filter((call) => call.startsWith("phases/PO"))).toEqual([]);
  });

  test("the official table decides what shows: its failure hides the extras, an extra's failure leaves the table", async ({ page }) => {
    await page.clock.install();
    let broken = officialTable();
    await page.route(path("phases/RS/.*"), (route) => broken?.test(route.request().url()) ? route.fulfill({ status: 503, json: {} }) : route.fallback());
    const fails = async (message) => {
      await expect.poll(async () => {
        await page.clock.fastForward(1000);
        return page.getByText(message).isVisible();
      }, { timeout: 15_000 }).toBe(true);
    };
    const seen = record(page);
    await page.goto("/2025/standings");
    await fails("Could not load standings.");
    await expect(page.locator("main table")).toHaveCount(0);
    broken = null;
    await page.locator("#standings-panel").getByRole("button", { name: /retry|try again/i }).click();
    await expect(page.locator("main table").first()).toBeVisible();
    expect(extras(seen)).toEqual(["advanced/standings", "phases/RS/results", "phases/RS/standings/race"]);

    broken = path("phases/RS/results");
    await page.reload();
    await fails(/Game results are unavailable/);
    await expect(page.locator("main table").first()).toBeVisible();
  });
});

const GAME_STATS = /^games\/\d+\/(.+)$/;
const stats = (seen) => seen.calls.map((call) => call.match(GAME_STATS)?.[1]).filter(Boolean).sort();
const OVERVIEW = ["advanced", "box-score", "play-by-play", "team-flow"];
const ROUND = /\/api\/seasons\/\d{4}\/games\?.*round=/;

// Opens a round on the Games page, with `change` applied to the listed row of one game.
async function openRound(page, season, round, gameCode, change) {
  if (change) {
    await page.route(ROUND, async (route) => {
      const response = await route.fetch();
      const data = await response.json();
      for (const game of data.games) if (game.gameCode === gameCode) Object.assign(game, change);
      await route.fulfill({ response, json: data });
    });
  }
  await page.goto(`/${season}/games?round=${round}`);
  await expect(page.locator(`#match-${gameCode}`)).toBeVisible({ timeout: 15_000 });
}

test.describe("game", () => {
  for (const season of ["2025", "2026"]) {
    test(`a ${season} game listed as played starts its stats with the report`, async ({ page, request }) => {
      const { games } = await (await request.get(`${API}/seasons/${season}/games?status=played&order=asc&limit=1`)).json();
      const [{ gameCode, roundNumber }] = games;
      const seen = record(page);
      await openRound(page, season, roundNumber, gameCode);
      const release = await hold(page, path(`games/${gameCode}`));
      seen.live.length = 0;
      await page.locator(`#match-${gameCode}`).click();
      await expect.poll(() => stats(seen)).toEqual(OVERVIEW);
      await expect(page.getByRole("tablist", { name: "Game detail" })).toHaveCount(0);
      release();
      await expect(page.getByRole("tablist", { name: "Game detail" }).getByRole("tab")).toHaveCount(7);
      expect(stats(seen)).toEqual(OVERVIEW);
      expect(seen.live.filter((call) => call.endsWith("/events"))).toEqual([]);
    });
  }

  test("a direct visit waits for the report, played or cancelled", async ({ page }) => {
    for (const [address, code, expected] of [["/2025/games/1", 1, OVERVIEW], ["/2019/games/300", 300, []]]) {
      const seen = record(page);
      const release = await hold(page, path(`games/${code}`));
      const opened = page.waitForRequest(path(`games/${code}`));
      await page.goto(address);
      await opened;
      await expect(page.getByLabel("Loading the game")).toBeAttached();
      expect(stats(seen), address).toEqual([]);
      release();
      await expect(page.getByRole("tablist", { name: "Game detail" })).toBeVisible();
      await expect.poll(() => stats(seen), address).toEqual(expected);
      await page.unrouteAll({ behavior: "wait" });
      page.removeAllListeners("request");
    }
  });

  for (const [reason, change] of [
    ["another season's row", { seasonCode: "E2024" }],
    ["a scored row not marked as played", { played: false, status: "scheduled" }],
    ["a postponed row", { status: "postponed" }],
  ]) {
    test(`${reason} is no proof that the game was played`, async ({ page }) => {
      const seen = record(page);
      await openRound(page, "2025", 1, 4, change);
      const release = await hold(page, path("games/4"));
      await page.locator("#match-4").click();
      await expect(page.getByLabel("Loading the game")).toBeAttached();
      expect(stats(seen)).toEqual([]);
      release();
      await expect.poll(() => stats(seen)).toEqual(OVERVIEW);
    });
  }

  test("a list older than the stale time is no proof either", async ({ page }) => {
    await page.clock.install();
    const seen = record(page);
    await openRound(page, "2025", 1, 4);
    const release = await hold(page, path("games/4"));
    await page.clock.fastForward("05:01");
    await page.locator("#match-4").click();
    await expect(page.getByLabel("Loading the game")).toBeAttached();
    expect(stats(seen)).toEqual([]);
    release();
    await expect.poll(() => stats(seen)).toEqual(OVERVIEW);
  });

  test("a cancelled fixture opened from its round requests no stats", async ({ page }) => {
    const seen = record(page);
    await openRound(page, "2019", 29, 253);
    await page.locator("#match-253").click();
    await expect(page.getByText(/was not played because the season was cancelled/)).toBeVisible();
    expect(stats(seen)).toEqual([]);
  });

  test("the report overrules a list that says the game was played", async ({ page }) => {
    const seen = record(page);
    await openRound(page, "2019", 29, 253, { played: true, status: "completed", localScore: 80, roadScore: 70 });
    await page.locator("#match-253").click();
    await expect(page.getByText(/was not played because the season was cancelled/)).toBeVisible();
    await expect(page.getByRole("tablist", { name: "Game detail" }).getByRole("tab")).toHaveText(["Overview"]);
    expect(stats(seen)).toEqual(OVERVIEW);
  });

  test("another tab starts only its own requests", async ({ page }) => {
    const seen = record(page);
    await openRound(page, "2025", 1, 4);
    const release = await hold(page, path("games/4"));
    await page.evaluate(() => {
      window.history.pushState(null, "", "/2025/games/4?tab=shooting");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect.poll(() => stats(seen)).toEqual(["box-score", "shots"]);
    release();
    await expect(page.getByRole("tab", { name: "Shooting", exact: true })).toHaveAttribute("aria-selected", "true");
    expect(stats(seen)).toEqual(["box-score", "shots"]);
  });
});
