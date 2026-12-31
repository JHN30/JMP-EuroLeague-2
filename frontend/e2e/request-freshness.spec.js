import { test, expect } from "@playwright/test";
import { freshTime, FRESH_MS } from "../src/lib/freshness.js";
import { HOME, serveHome, setSchedule } from "./support/home";

// Which answers are used again, refreshed or aborted: past seasons, an open Home, the shared records and abandoned requests.
const API = "http://localhost:3000/api";
const DAY = 24 * 60 * 60 * 1000;

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

// The page's API requests, without the seasons prefix: started, answered and aborted. In development React's Strict Mode mounts a
// component twice, so a query that takes the signal starts, aborts and starts again: count what is answered, not what is started.
function record(page) {
  const path = (request) => {
    const url = new URL(request.url());
    return url.pathname.startsWith("/api/seasons") ? url.pathname.replace(/^\/api\/seasons\/?/, "") + url.search : null;
  };
  const seen = { started: [], answered: [], aborted: [] };
  const add = (list, request) => {
    if (path(request) !== null) list.push(path(request));
  };
  page.on("request", (request) => add(seen.started, request));
  page.on("requestfinished", (request) => add(seen.answered, request));
  page.on("requestfailed", (request) => {
    if (request.failure()?.errorText === "net::ERR_ABORTED") add(seen.aborted, request);
  });
  // Until every request has ended and none has started for a while. The page's own "networkidle" only counts once per visit.
  seen.quiet = async () => {
    let before = -1;
    await expect.poll(() => {
      const open = seen.started.length - seen.answered.length - seen.aborted.length;
      const same = seen.started.length === before;
      before = seen.started.length;
      return open === 0 && same;
    }, { intervals: [300], timeout: 20_000 }).toBe(true);
  };
  seen.clear = () => Object.values(seen).forEach((list) => Array.isArray(list) && list.splice(0));
  return seen;
}

async function hold(page, pattern) {
  let release;
  const open = new Promise((resolve) => { release = resolve; });
  await page.route(pattern, async (route) => {
    await open;
    await route.fallback();
  });
  return release;
}

const settled = async (page, seen) => {
  await expect(page.locator("main .skeleton")).toHaveCount(0, { timeout: 30_000 });
  await seen.quiet();
};

// Opens Home with its first answers on screen: moving the clock while the page still loads would freeze its animations.
async function openHome(page, seen, season) {
  await page.goto(`/${season}/home`);
  await expect(page.locator(".result-row")).toHaveCount(10, { timeout: 30_000 });
  await settled(page, seen);
}

// Six minutes later, back on the tab (React Query listens on window).
async function refocus(page, after = "06:00") {
  await page.clock.fastForward(after);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
}

const section = (page, name) => page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name, exact: true });

// Changes GET /seasons/default (null: it fails) and, with `extra`, both lists of seasons.
async function serveDefault(page, season, extra = []) {
  await page.route(/\/api\/seasons(?:\/default)?$/, async (route) => {
    const isDefault = route.request().url().endsWith("/default");
    if (isDefault && season() === null) return route.fulfill({ status: 503, json: {} });
    const response = await route.fetch();
    const body = await response.json();
    body.seasons.unshift(...extra);
    if (isDefault) body.seasonCode = season();
    return route.fulfill({ response, json: body });
  });
}

test("only a known past season's own answers stay fresh for a day", () => {
  const client = (current, years = [2027, 2026, 2025, 2012]) => {
    const seasons = years.map((year) => ({ seasonCode: String(year), startYear: year }));
    return { getQueryData: ([key]) => key === "seasons" ? (years.length ? { seasons } : undefined) : current };
  };
  const now = client("2026");
  expect(freshTime(now, ["standings", "2025", "RS"])).toBe(DAY);
  expect(freshTime(now, ["game", "2012", "1"])).toBe(DAY);
  for (const [cache, key, reason] of [
    [now, ["standings", "2026", "RS"], "the current season"],
    [now, ["standings", "2027", "RS"], "a later season"],
    [now, ["standings", "2011", "RS"], "a season outside the catalog"],
    [now, ["standings", null, "RS"], "no season"],
    [client(undefined), ["standings", "2012", "RS"], "the current season is unknown"],
    [client(null), ["standings", "2012", "RS"], "there is no current season"],
    [client("2026", []), ["standings", "2012", "RS"], "no catalog"],
    [client("2026", [2025]), ["standings", "2025", "RS"], "the current season is missing from the catalog"],
    [now, ["player-career", "2012", "2026,2025"], "a player's key"],
    [now, ["head-to-head", "2012", "2025", ""], "a club's key"],
    [now, ["records", "2012", "pts", "total"], "the records"],
    [now, ["seasons"], "the catalog"],
  ]) expect(freshTime(cache, key), reason).toBe(FRESH_MS);
});

test.describe("back on the tab after six minutes", () => {
  for (const season of ["2025", "2012"]) {
    test(`${season} Home refreshes only the seasons`, async ({ page }) => {
      await page.clock.install();
      const seen = record(page);
      await openHome(page, seen, season);
      seen.clear();
      await refocus(page);
      await expect.poll(() => seen.answered.length).toBeGreaterThanOrEqual(2);
      await seen.quiet();
      expect(seen.started.sort()).toEqual(["", "default"]);
    });
  }

  test("2026 Home stays on screen while one combined answer and the race refresh it", async ({ page }) => {
    await page.clock.install();
    let points = null;
    await serveHome(page, (home) => {
      if (points !== null) home.recent.games[0].localScore = points;
    });
    const seen = record(page);
    await openHome(page, seen, "2026");
    seen.clear();
    points = 199;
    const release = await hold(page, HOME);
    await refocus(page);
    await expect.poll(() => seen.started.length).toBeGreaterThanOrEqual(4);
    await expect(page.locator(".result-row")).toHaveCount(10);
    await expect(page.locator("main .skeleton")).toHaveCount(0);
    release();
    await expect(page.locator(".result-row").first()).toContainText("199");
    await seen.quiet();
    expect(seen.started.sort()).toEqual(["", "2026/home", "2026/phases/RS/standings/race", "default"]);
    // And again, once that answer is old too.
    seen.clear();
    points = 198;
    await refocus(page);
    await expect(page.locator(".result-row").first()).toContainText("198");
    await seen.quiet();
    expect(seen.started.filter((call) => call.startsWith("2026/")).sort()).toEqual(["2026/home", "2026/phases/RS/standings/race"]);
  });

  test("a new round refreshes without requesting the previous fixtures or highs", async ({ page }) => {
    await page.clock.install();
    const seen = record(page);
    await openHome(page, seen, "2026");
    seen.clear();
    let nextRound;
    await serveHome(page, (home) => {
      nextRound = home.upcomingRound.roundNumber + 1;
      home.upcomingRound.roundNumber = nextRound;
      home.roundHighs.roundNumber = nextRound - 1;
      for (const game of [...home.scheduled.games, ...home.upcomingRound.games]) {
        game.roundNumber = nextRound;
        game.roundName = `Round ${nextRound}`;
      }
      home.recent.games[0].roundNumber = nextRound - 1;
      home.recent.games[0].localScore = 198;
    });
    await refocus(page);
    await expect(page.locator(".result-row").first()).toContainText("198");
    await expect(page.locator("main h1")).toContainText(`Round ${nextRound}`);
    await settled(page, seen);
    expect(seen.started.sort()).toEqual(["", "2026/home", "2026/phases/RS/standings/race", "default"]);
  });

  for (const failed of [false, true]) {
    test(`resuming before timers run refreshes round data after a ${failed ? "failed" : "partial"} answer`, async ({ page }) => {
      await page.clock.install();
      const seen = record(page);
      let highs, fixtures;
      await serveHome(page, (home) => {
        highs = `2026/season-highs?phase=${home.roundHighs.phaseCode}&round=${home.roundHighs.roundNumber}`;
        fixtures = `2026/games?limit=100&order=asc&phase=${home.upcomingRound.phaseCode}&round=${home.upcomingRound.roundNumber}`;
        home.roundHighs.cards.find((card) => card.metric === "pointsScored").record.value = 27;
      });
      await openHome(page, seen, "2026");
      const points = page.getByRole("link").filter({ has: page.getByText("Points", { exact: true }) }).locator(".round-value");
      await expect(points).toHaveText("27");
      seen.clear();
      if (failed) await page.route(HOME, (route) => route.fulfill({ status: 503, json: {} }));
      else await serveHome(page, (home) => { home.roundHighs = null; });
      await page.route(/\/2026\/season-highs\?/, async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        data.cards.find((card) => card.metric === "pointsScored").record.value = 56;
        await route.fulfill({ response, json: data });
      });

      // Only advance wall time. A suspended tab can regain focus before its stale timers fire.
      await page.clock.setSystemTime(new Date(await page.evaluate(() => Date.now()) + 360_000));
      await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
      await expect.poll(() => seen.answered).toContain("2026/home");
      await seen.quiet();
      expect(seen.started.filter((path) => path.includes("round=")).sort()).toEqual(failed ? [fixtures, highs] : [highs]);
      expect(seen.started.filter((path) => path === "2026/home")).toHaveLength(1);
      await expect(points).toHaveText("56");
    });
  }

  for (const empty of [true, false]) {
    test(`missing regular season results with ${empty ? "an empty schedule" : "upcoming games"}`, async ({ page }) => {
      await page.clock.install();
      const seen = record(page);
      await openHome(page, seen, "2026");
      await expect(page.locator("main h1")).toContainText("Round");
      seen.clear();
      await serveHome(page, (home) => {
        if (empty) setSchedule(home, []);
        else home.regularSeasonResults = null;
      });
      await refocus(page);
      await expect.poll(() => seen.answered).toContain("2026/home");
      await expect(page.locator("main h1")).toContainText(empty ? "Season overview" : "Round");
      await seen.quiet();
      const expected = ["", "2026/home", "2026/phases/RS/standings/race", "default"];
      if (!empty) expected.push("2026/phases/RS/results");
      expect(seen.started.sort()).toEqual(expected.sort());
    });
  }

  for (const missing of ["roundHighs", "upcomingRound"]) {
    test(`a missing ${missing} for the same round still refreshes individually`, async ({ page }) => {
      await page.clock.install();
      const seen = record(page);
      await openHome(page, seen, "2026");
      seen.clear();
      let expected;
      await serveHome(page, (home) => {
        const { phaseCode, roundNumber } = home[missing];
        const path = missing === "roundHighs" ? "season-highs?" : "games?limit=100&order=asc&";
        expected = `2026/${path}phase=${phaseCode}&round=${roundNumber}`;
        home[missing] = null;
      });
      await refocus(page);
      await expect.poll(() => seen.answered).toContain("2026/home");
      await seen.quiet();
      expect(seen.started.sort()).toEqual(["", "2026/home", "2026/phases/RS/standings/race", expected, "default"].sort());
    });
  }

  test("a section missing from the refresh costs only its own request", async ({ page }) => {
    await page.clock.install();
    let partial = false;
    await serveHome(page, (home) => {
      if (partial) home.teamStats = null;
    });
    const seen = record(page);
    await openHome(page, seen, "2026");
    seen.clear();
    partial = true;
    await refocus(page);
    await expect.poll(() => seen.answered).toContain("2026/team-stats?phase=RS");
    await seen.quiet();
    expect(seen.started.sort()).toEqual(["", "2026/home", "2026/phases/RS/standings/race", "2026/team-stats?phase=RS", "default"]);
  });

  test("a failed refresh falls back to each widget's request and is not repeated", async ({ page }) => {
    await page.clock.install();
    const seen = record(page);
    await openHome(page, seen, "2026");
    seen.clear();
    await page.route(HOME, (route) => route.fulfill({ status: 503, json: {} }));
    await refocus(page);
    await expect.poll(() => seen.answered.filter((call) => call.startsWith("2026/")).length).toBeGreaterThan(8);
    await seen.quiet();
    expect(seen.started.filter((call) => call === "2026/home")).toHaveLength(1);
    expect(new Set(seen.started).size).toBe(seen.started.length);
    await expect(page.locator(".result-row")).toHaveCount(10);
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  });

  test("a past season's Standings refresh nothing, also when opened again", async ({ page }) => {
    await page.clock.install();
    const seen = record(page);
    await page.goto("/2025/standings");
    await expect(page.getByRole("table").first()).toBeVisible({ timeout: 30_000 });
    await settled(page, seen);
    seen.clear();
    await refocus(page);
    await expect.poll(() => seen.answered.length).toBeGreaterThanOrEqual(2);
    await seen.quiet();
    expect(seen.started.sort()).toEqual(["", "default"]);
    // Away for less than the five minutes an unused answer is kept.
    await section(page, "Records").click();
    await expect(page.getByRole("region", { name: "Popular records" })).toBeVisible();
    await settled(page, seen);
    await page.clock.fastForward("03:00");
    seen.clear();
    await section(page, "Standings").click();
    await expect(page.getByRole("table").first()).toBeVisible();
    await settled(page, seen);
    expect(seen.started).toEqual([]);
    // Away for longer, the answers are gone and load again.
    await section(page, "Records").click();
    await expect(page.getByRole("region", { name: "Popular records" })).toBeVisible();
    await settled(page, seen);
    await page.clock.fastForward("06:00");
    seen.clear();
    await section(page, "Standings").click();
    await expect.poll(() => seen.answered).toContain("2025/phases/RS/standings");
  });

  const standings = "2025/phases/RS/standings";
  for (const [name, season, extra] of [
    ["the current season", () => "E2025", []],
    ["a season later than the current one", () => "E2024", []],
    ["a season while the current one is unknown", () => null, []],
  ]) {
    test(`${name} is refreshed as before`, async ({ page }) => {
      await page.clock.install();
      await serveDefault(page, season, extra);
      const seen = record(page);
      await page.goto("/2025/standings");
      await expect(page.getByRole("table").first()).toBeVisible({ timeout: 30_000 });
      await seen.quiet();
      seen.clear();
      await refocus(page);
      await expect.poll(() => seen.answered).toContain(standings);
      await page.unrouteAll({ behavior: "wait" });
    });
  }

  test("the season that was current stops refreshing once a new one is", async ({ page }) => {
    await page.clock.install();
    let current = "E2025";
    await serveDefault(page, () => current);
    const seen = record(page);
    await page.goto("/2025/standings");
    await expect(page.getByRole("table").first()).toBeVisible({ timeout: 30_000 });
    await settled(page, seen);
    current = "E2026";
    seen.clear();
    await refocus(page);
    await expect.poll(() => seen.answered).toContain(standings);
    await expect.poll(() => seen.answered).toContain("default");
    await seen.quiet();
    seen.clear();
    await refocus(page);
    await expect.poll(() => seen.answered).toContain("default");
    await seen.quiet();
    expect(seen.started.sort()).toEqual(["", "default"]);
  });
});

test.describe("records shared by every season", () => {
  const isRecords = (call) => call.includes("/records/");
  const seasonSelect = (page) => page.getByLabel("Selected season").first();

  test("the book and a metric open once for all seasons, with the badge and links of the one shown", async ({ page }) => {
    // The first player record is this season's, so its badge depends on the season shown.
    await page.route(/\/records\/player-seasons/, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.records[0].seasonCode = "E2026";
      await route.fulfill({ response, json: body });
    });
    const seen = record(page);
    await page.goto("/2026/records");
    const open = page.getByRole("region", { name: "Popular records" }).getByRole("link", { name: /^Points/ }).first();
    await expect(open).toHaveAttribute("href", "/2026/records?type=player&metric=pointsScored");
    await open.click();
    await expect(page.getByText(/^New in 2026/).first()).toBeVisible();
    await seen.quiet();
    expect([...new Set(seen.answered.filter(isRecords))].sort()).toEqual(["2026/records/book", "2026/records/player-seasons?metric=pointsScored"]);
    expect(seen.answered.filter(isRecords)).toHaveLength(2);

    seen.clear();
    await seasonSelect(page).selectOption("2025");
    await expect(page).toHaveURL(/\/2025\/records$/);
    await expect(open).toHaveAttribute("href", "/2025/records?type=player&metric=pointsScored");
    await open.click();
    await expect(page.locator("main ol li").first()).toBeVisible();
    await expect(page.getByText(/^New in 2026/)).toHaveCount(0);
    await seen.quiet();
    expect(seen.started.filter(isRecords)).toEqual([]);

    // Totals and per game are answers of their own, asked under the season shown.
    await page.getByRole("button", { name: "Per game" }).click();
    await expect.poll(() => seen.answered.filter(isRecords)).toEqual(["2025/records/player-seasons?metric=pointsScored&per=game"]);
    await page.goBack();
    await expect(page.getByRole("button", { name: "Totals" })).toHaveAttribute("aria-pressed", "true");
    await seen.quiet();
    expect(seen.answered.filter(isRecords)).toHaveLength(1);
  });

  test("an old view is refreshed under the season now selected", async ({ page }) => {
    await page.clock.install();
    const seen = record(page);
    await page.goto("/2026/records");
    await expect(page.locator("main ol li").first()).toBeVisible({ timeout: 30_000 });
    await settled(page, seen);
    await seasonSelect(page).selectOption("2024");
    await expect(page).toHaveURL(/\/2024\/records$/);
    await settled(page, seen);
    seen.clear();
    await refocus(page);
    await expect.poll(() => seen.answered.filter(isRecords)).toEqual(["2024/records/book"]);
  });
});

test.describe("requests nobody waits for any more", () => {
  // Leaves while `call` is held, then lets it go: it was aborted, is not asked for again and nothing replaced or failed.
  async function expectAborted(page, seen, call, release) {
    const count = (list) => list.filter((path) => call.test(path)).length;
    await expect.poll(() => count(seen.started) - count(seen.aborted)).toBe(0);
    const started = count(seen.started);
    expect(started).toBeGreaterThan(0);
    release();
    // React Query's first retry would come after a second.
    await page.waitForTimeout(1500);
    expect(count(seen.started)).toBe(started);
    expect(count(seen.answered)).toBe(0);
  }

  // Everything started for `call` but the last (Strict Mode's second mount) has ended.
  const waiting = (seen, call) => expect.poll(() => {
    const count = (list) => list.filter((path) => call.test(path)).length;
    return count(seen.started) - count(seen.aborted);
  }).toBe(1);

  for (const [name, address, call, leave] of [
    ["a record", "/2026/records?type=player&metric=pointsScored", /records\/player-seasons/, (page) => section(page, "Teams").click()],
    ["the record book", "/2026/records", /records\/book/, (page) => section(page, "Teams").click()],
    ["a career", "/2025/players/003733?tab=seasons", /\/career$/, (page) => page.getByRole("tab", { name: "Statistics" }).click()],
    ["a career's advanced figures", "/2025/players/003733?tab=seasons", /\/career\/advanced$/, (page) => page.getByRole("tab", { name: "Statistics" }).click()],
    ["a player's shots", "/2025/players/003733?tab=shooting", /players\/003733\/shots/, (page) => page.getByRole("tab", { name: "Statistics" }).click()],
    ["a position's shot counts", "/2025/players/003733?tab=shooting", /shots\/summary/, (page) => page.getByRole("tab", { name: "Statistics" }).click()],
    ["a club's shots", "/2025/teams/MAD?tab=shooting", /teams\/MAD\/shots/, (page) => page.getByRole("tab", { name: "Statistics" }).click()],
    ["a game's shots", "/2025/games/1?tab=shooting", /games\/1\/shots/, (page) => page.getByRole("tab", { name: "Box score" }).click()],
  ]) {
    test(`leaving ${name} aborts it`, async ({ page }) => {
      const seen = record(page);
      const release = await hold(page, call);
      await page.goto(address);
      await waiting(seen, call);
      await leave(page);
      await expectAborted(page, seen, call, release);
      await settled(page, seen);
      await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
    });
  }

  test("a game's shots aborted with their tab load when it is opened again", async ({ page }) => {
    const seen = record(page);
    const call = /games\/1\/shots/;
    const release = await hold(page, call);
    await page.goto("/2025/games/1?tab=shooting");
    await waiting(seen, call);
    await page.getByRole("tab", { name: "Box score" }).click();
    await expect.poll(() => seen.aborted.filter((path) => call.test(path)).length).toBeGreaterThan(0);
    release();
    await page.getByRole("tab", { name: "Shooting", exact: true }).click();
    await expect.poll(() => seen.answered.filter((path) => call.test(path))).toHaveLength(1);
    await expect(page.getByLabel("Loading shot chart")).toHaveCount(0);
    // The team comparison wants the same shots, so moving there asks for nothing.
    await page.getByRole("tab", { name: "Team comparison" }).click();
    await settled(page, seen);
    expect(seen.answered.filter((path) => call.test(path))).toHaveLength(1);
  });

  test("a whole position's shots are dropped when another player is chosen", async ({ page }) => {
    const seen = record(page);
    const call = /2025\/shots\?/;
    const release = await hold(page, call);
    await page.goto("/2025/players/003733?tab=shooting");
    const picker = page.getByRole("combobox", { name: /^Compare with a/ });
    const choices = page.getByRole("listbox", { name: /^Compare with a/ }).getByRole("option");
    await picker.click();
    await choices.first().click();
    await waiting(seen, call);
    await picker.click();
    await choices.nth(3).click();
    await expectAborted(page, seen, call, release);
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  });

  test("a newer Players search replaces the one before it", async ({ page }) => {
    const seen = record(page);
    await page.goto("/2025/players");
    await expect(page.locator('main a[href*="/players/"]').first()).toBeVisible({ timeout: 30_000 });
    await settled(page, seen);
    const cards = page.locator('main a[href*="/players/"]');
    const before = await cards.count();
    const call = /search=nav/;
    const release = await hold(page, call);
    const search = page.getByLabel("Search players");
    await search.fill("nav");
    await waiting(seen, call);
    // The list stays while the next one loads.
    await expect(cards).toHaveCount(before);
    await search.fill("abalde");
    await expect(cards).toHaveCount(1);
    await expectAborted(page, seen, call, release);
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText(/abalde/i);
  });

  test("a failed search is still an error with a retry", async ({ page }) => {
    await page.route(/search=llull/, (route) => route.fulfill({ status: 503, json: {} }));
    const seen = record(page);
    await page.goto("/2025/players");
    await expect(page.locator('main a[href*="/players/"]').first()).toBeVisible({ timeout: 30_000 });
    await settled(page, seen);
    await page.getByLabel("Search players").fill("llull");
    const retry = page.getByRole("button", { name: "Retry" });
    // After the three retries, 1, 2 and 4 seconds apart.
    await expect(retry).toBeVisible({ timeout: 15_000 });
    await page.unroute(/search=llull/);
    await retry.click();
    const cards = page.locator('main a[href*="/players/"]');
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText(/llull/i);
  });

  test("closing a Compare picker drops its search and reopening loads it again", async ({ page }) => {
    const seen = record(page);
    await page.goto("/2025/compare?view=players");
    const first = page.getByRole("combobox", { name: "Player A", exact: true });
    const call = /search=nav/;
    const release = await hold(page, call);
    await first.fill("nav");
    await waiting(seen, call);
    await page.getByRole("combobox", { name: "Player B", exact: true }).focus();
    await expectAborted(page, seen, call, release);
    await first.focus();
    await expect.poll(() => seen.answered.filter((path) => call.test(path))).toHaveLength(1);
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  });

  test("a closed Compare picker cannot keep the other picker's old search alive", async ({ page }) => {
    const seen = record(page);
    await page.goto("/2025/compare?view=players");
    const [first, second] = ["Player A", "Player B"].map((name) => page.getByRole("combobox", { name, exact: true }));
    const call = /search=nav/;
    const release = await hold(page, call);
    await first.fill("nav");
    await waiting(seen, call);
    await second.fill("nav");
    await expect.poll(() => seen.started.filter((path) => call.test(path))).toHaveLength(2);
    await waiting(seen, call);
    await second.fill("llull");
    await expectAborted(page, seen, call, release);
    await expect(page.getByRole("option", { name: /llull/i })).toBeVisible();
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  });

  test("a shared search survives until the last enabled picker closes", async ({ page }) => {
    await page.clock.install();
    const seen = record(page);
    await page.goto("/2025/compare?view=players");
    const [first, second] = ["Player A", "Player B"].map((name) => page.getByRole("combobox", { name, exact: true }));
    const call = /search=nav/;
    const release = await hold(page, call);
    await first.fill("nav");
    await waiting(seen, call);
    // Open both lists together without moving keyboard focus away from the first input.
    await second.evaluate((input) => {
      input.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "nav");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect(second).toHaveAttribute("aria-expanded", "true");
    await page.clock.fastForward(300); // Pass the second picker's 250 ms debounce.
    await first.fill("abalde");
    await expect(page.getByRole("option", { name: /abalde/i })).toBeVisible();
    expect(seen.started.filter((path) => call.test(path))).toHaveLength(1);
    expect(seen.aborted.filter((path) => call.test(path))).toHaveLength(0);
    await second.dispatchEvent("focusout");
    await expectAborted(page, seen, call, release);
  });
});
