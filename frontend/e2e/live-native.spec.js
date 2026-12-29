import { Buffer } from "node:buffer";
import { test, expect } from "@playwright/test";

const now = "2026-12-03T19:00:00+01:00";
const api = "http://localhost:3000/api";
const team = (name, clubCode) => ({ name, abbreviatedName: name, clubCode, tvCode: clubCode });
function fixture(gameCode, minutes, extra = {}) {
  return {
    gameCode, roundNumber: 13, phaseCode: "RS", phaseName: "Regular Season",
    localTeam: team("Real Madrid", "RMB"), roadTeam: team("Olympiacos", "OLY"),
    scheduledAt: minutes === null ? null : new Date(Date.parse(now) + minutes * 60_000).toISOString(),
    played: false, status: "scheduled", ...extra,
  };
}

test.use({ timezoneId: "Europe/Belgrade" });

test.beforeEach(async ({ request, page }) => {
  expect((await (await request.get(api + "/health")).json()).target).toBe("local");
  await page.clock.setFixedTime(new Date(now));
  await page.addInitScript(at => {
    localStorage.setItem("analytics-consent", JSON.stringify({ choice: "rejected", at }));
  }, new Date(now).toISOString());
});

async function setup(page, games = []) {
  const requests = [];
  const { seasonCode } = await (await page.request.get(api + "/seasons/default")).json();
  const year = seasonCode.slice(-4);
  await page.route("**/api/live**", route => {
    requests.push(route.request().url());
    return route.fulfill({ status: 503 });
  });
  await page.route("**/api/seasons/*/games**", route => {
    const url = new URL(route.request().url());
    const code = url.pathname.split("/games/")[1];
    if (code) {
      const game = games.find(g => String(g.gameCode) === code);
      return route.fulfill({ status: game ? 200 : 404, json: { game } });
    }
    const offset = Number(url.searchParams.get("offset"));
    const limit = Number(url.searchParams.get("limit") || 100);
    return route.fulfill({ json: { games: games.slice(offset, offset + limit),
      pagination: { offset, limit, total: games.length, hasMore: offset + limit < games.length } } });
  });
  return { year, url: `/${year}/live`, requests };
}

test("offline replay isolates viewers, seeks through a correction and validates local files", async ({ page, context }) => {
  const { url, requests } = await setup(page);
  await page.goto(url);
  await page.getByRole("link", { name: "Replay lab" }).click();
  const board = page.getByRole("region", { name: "Replay scoreboard" });
  const button = name => page.getByRole("button", { name, exact: true });
  await expect(board).toContainText("Pregame");
  const other = await context.newPage();
  const second = await setup(other);
  await other.goto(page.url());
  await expect(other.getByRole("region", { name: "Replay scoreboard" })).toContainText("Pregame");
  await page.getByLabel("Playback speed").selectOption("5");
  await button("Play").click();
  await expect(board).toContainText("2–0");
  await button("Pause").click();
  for (let i = 0; i < 2; i++) {
    await button("Final state").click();
    await expect(board).toContainText("80–78");
    await button("Pregame").click();
    await expect(board).toContainText("0–0");
    await expect(board).not.toContainText("Final");
  }
  await expect(other.getByRole("region", { name: "Replay scoreboard" })).toContainText("Pregame");
  await other.close();
  const file = page.getByLabel(/Local recording/);
  for (const bad of ["", "{}", '{"season":"E2026","game":"1","events":[{}]}']) {
    await file.setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from(bad) });
    await expect(file).toHaveAccessibleDescription(/valid game recording/);
  }
  const data = { TeamA: "Home", TeamB: "Away", ScoreA: 18, ScoreB: 12, Live: true, Quarter: "2" };
  const recording = { season: "E2025", game: "9", events: [{ at: 1, endpoint: "header", httpStatus: 200, data }] };
  await file.setInputFiles({ name: "ok.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(recording)) });
  await expect(board).toContainText("18–12");
  await expect(file).toHaveAttribute("aria-invalid", "false");
  expect([...requests, ...second.requests]).toEqual([]);
  await page.getByRole("link", { name: "Exit replay" }).click();
  await expect(page.getByRole("link", { name: "Replay lab" })).toBeVisible();
});

test("Live canonicalizes the season without waking the demo or changing historical games", async ({ page }) => {
  const { year, url, requests } = await setup(page, [fixture(1, 60)]);
  await page.goto(`/${year - 1}/live`);
  await expect(page).toHaveURL(url);
  await expect(page.getByRole("heading", { name: "Live", exact: true })).toBeVisible();
  await page.goto(`/${year - 1}/games/1`);
  await expect(page).toHaveURL(/real-madrid-vs-olympiacos-1$/);
  await expect(page.getByRole("link", { name: "Back to Games" }).first()).toBeVisible();
  expect(requests).toEqual([]);
});

test("old preview bookmarks stay on site and preserve the requested game tab", async ({ page }) => {
  await stubEvents(page);
  const { year, url, requests } = await setup(page, [fixture(1, -10)]);
  await serveScores(page, year, [view(1)]);
  await page.goto(url + "?native=1");
  await expect(card(page, 1)).toContainText("02:18");
  await expect(card(page, 1)).toHaveAttribute("href", `/${year}/games/real-madrid-vs-olympiacos-1`);
  await page.goto(`/${year}/games/1?native=1&tab=box-score`);
  await expect(page.getByRole("tab", { name: "Box score", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => active(page)).toHaveLength(1);
  await expect(page.getByRole("link", { name: "Back to Games" }).first()).toBeVisible();
  expect(requests).toEqual([]);
});

test("a quiet day uses the next round without live demand", async ({ page }) => {
  const { url, requests } = await setup(page, [fixture(4, null), fixture(3, 1440), fixture(1, 1440), fixture(5, 2880), fixture(6, 2100, { roundNumber: 14 }), fixture(2, -1440, { played: true, localScore: 88, roadScore: 81 })]);
  await page.goto(url);
  await expect(page.getByText("No games today.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Upcoming round" })).toBeVisible();
  const next = page.getByRole("link", { name: /Next tip.*Real Madrid vs Olympiacos/i });
  await expect(next).toHaveAttribute("href", await card(page, 1).getAttribute("href"));
  await expect(next.locator("time")).toHaveAttribute("datetime", fixture(1, 1440).scheduledAt);
  await expect(page.locator("main h3")).toHaveCount(3);
  await expect(page.locator("[data-live-card]")).toHaveCount(4);
  await expect(page.locator("[data-live-card]").last()).toHaveAttribute("data-live-card", "2");
  expect(requests).toEqual([]);
});

test("empty and failed schedules have distinct states and retry", async ({ page }) => {
  const { url, requests } = await setup(page);
  await page.route("**/api/seasons/*/games?*", route => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto(url);
  await expect(page.getByText("Could not load the schedule.")).toBeVisible();
  await page.getByRole("button", { name: /retry|try again/i }).click();
  await expect(page.getByText("No upcoming games scheduled.")).toBeVisible();
  await expect(page.getByText("No games today.")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /View season games/ })).toHaveAttribute("href", url.replace("/live", "/games"));
  expect(requests).toEqual([]);
});

const card = (page, code) => page.locator(`[data-live-card="${code}"]`);
const view = (code, extra = {}) => ({
  revision: 1, opensAt: Date.parse(now) - 7200_000, done: false, scheduled: false,
  delayed: false, phase: "in-progress", status: "active", validAt: now,
  score: [85, 82], period: "Q4", clock: "02:18", ...extra, code,
});
async function serveScores(page, year, replies) {
  const calls = [];
  await page.route("**/api/live/games?*", route => {
    const params = new URL(route.request().url()).searchParams;
    const keys = params.get("games").split(",").map(Number);
    calls.push(keys);
    const games = replies.filter(item => keys.includes(item.code)).map(item => ({ ...item, key: `E${year}:${item.code}` }));
    return route.fulfill({ json: { games } });
  });
  return calls;
}

test("groups confirmed scores, time changes, unavailable, published and postponed cards", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 2000 });
  const { year, url, requests } = await setup(page, [
    fixture(5, -120, { played: true, localScore: 90, roadScore: 80 }), fixture(2, 100),
    fixture(4, -65), fixture(3, -30), fixture(1, 40), fixture(6, 0, { status: "postponed" }), fixture(7, -10),
  ]);
  const calls = await serveScores(page, year, [view(4), view(7, { scheduled: true, opensAt: Date.parse(now) + 55 * 60_000, phase: "waiting", score: null })]);
  await page.goto(url);
  await expect(card(page, 4)).toContainText("02:18");
  await expect(page.getByText("Awaiting update")).toHaveCount(0);
  await expect(page.locator("h2").filter({ hasText: "Today" }).locator(".badge")).toHaveText("4");
  await expect(card(page, 3)).toHaveAccessibleName(/Scheduled.*(18:30|6:30)/i);
  await expect(card(page, 3).locator("time")).toBeVisible();
  await expect(card(page, 6)).toHaveAccessibleName(/Postponed/);
  await expect(card(page, 5)).toContainText("90–80");
  await expect(card(page, 6)).toContainText("Postponed");
  await expect(card(page, 7)).toContainText(/20:00|8:00/);
  await expect.poll(() => page.locator("[data-live-card]").evaluateAll(links => links.map(el => Number(el.dataset.liveCard))))
    .toEqual([4, 3, 1, 7, 2, 5, 6]);
  expect(calls).toEqual([[3, 4, 7]]);
  expect(requests).toEqual([]);
});

async function refreshScores(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

test("a due fixture requests its score above later games on a phone, without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { year, url } = await setup(page, [-25, 50, 80, 95, 110].map((minutes, i) => fixture(i + 1, minutes)));
  const calls = await serveScores(page, year, [view(1)]);
  await page.goto(url);
  await expect(card(page, 1)).toHaveAccessibleName(/Live.*85.*82.*02:18/i);
  await expect(card(page, 1)).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(calls).toEqual([[1]]);
  await card(page, 1).focus();
  for (const code of [2, 3, 4, 5]) {
    await page.keyboard.press("Tab");
    await expect(card(page, code)).toBeFocused();
  }
});

test("when a later score goes live mid-Tab, update it in place until focus leaves the list", async ({ page }) => {
  const { year, url } = await setup(page, [fixture(1, -30), fixture(2, -10), fixture(3, 60)]);
  const scores = [];
  const calls = await serveScores(page, year, scores);
  await page.goto(url);
  await expect.poll(() => calls.length).toBeGreaterThan(0);
  await card(page, 1).focus();
  await page.keyboard.press("Tab");
  await expect(card(page, 2)).toBeFocused();
  scores.push(view(2));
  await refreshScores(page);
  await expect(card(page, 2)).toContainText("02:18");
  await expect(card(page, 2)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(card(page, 3)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("[data-live-card]").first()).toHaveAttribute("data-live-card", "2");
});

test("a score moving above a scrolled reader keeps the first visible game in place", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 540 });
  const { year, url } = await setup(page, Array.from({ length: 10 }, (_, i) => fixture(i + 1, -45)));
  const scores = [];
  const calls = await serveScores(page, year, scores);
  await page.goto(url);
  await expect.poll(() => calls.length).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready);
  await card(page, 4).evaluate(link => link.scrollIntoView({ block: "start" }));
  await expect.poll(() => calls.at(-1)).toContain(6);
  const before = await card(page, 4).boundingBox();
  scores.push(view(6));
  await refreshScores(page);
  await expect(page.locator("[data-live-card]").first()).toHaveAttribute("data-live-card", "6");
  await expect.poll(async () => Math.abs((await card(page, 4).boundingBox()).y - before.y)).toBeLessThan(2);
});

test("a broken crest uses the club code and enlarged text leaves space for both names", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const { year, url } = await setup(page, [fixture(1, -10, {
    localTeam: { ...team("Fenerbahce", "FBT"), crestUrl: "/missing-crest.png" },
    roadTeam: team("Panathinaikos", "PAO"),
  })]);
  await page.route("**/missing-crest.png*", route => route.fulfill({ status: 404 }));
  await serveScores(page, year, [view(1, { score: [108, 110] })]);
  await page.goto(url);
  await expect(card(page, 1)).toContainText("108–110");
  await expect(card(page, 1).getByText("FBT", { exact: true })).toBeVisible();
  await page.addStyleTag({ content: "html { font-size: 200% !important }" });
  await page.evaluate(() => document.fonts.ready);
  const bounds = await card(page, 1).evaluate(node => {
    const names = [...node.querySelectorAll(".live-name")];
    return {
      lines: names.map(el => Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight))),
      clipped: node.scrollWidth > node.clientWidth + 1,
      skip: document.querySelector(".skip-link").getBoundingClientRect().bottom,
    };
  });
  expect(Math.max(...bounds.lines)).toBeLessThanOrEqual(2);
  expect(bounds.clipped).toBe(false);
  expect(bounds.skip).toBeLessThanOrEqual(0);
  await page.locator(".skip-link").focus();
  await expect(page.locator(".skip-link")).toBeInViewport();
});

test("the first schedule page unlocks a bounded batch and a failed page can be retried", async ({ page }) => {
  const games = Array.from({ length: 401 }, (_, i) => fixture(i + 1, i === 400 ? 15 : null));
  const { url } = await setup(page, games);
  const offsets = [];
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  await page.route("**/api/seasons/*/games?*", async route => {
    const offset = Number(new URL(route.request().url()).searchParams.get("offset"));
    offsets.push(offset);
    if (offset === 100) await hold;
    if (offset === 400 && offsets.length === 5) return route.fulfill({ status: 503 });
    return route.fallback();
  });
  await page.goto(url);
  try {
    await expect.poll(() => offsets.length).toBe(4);
    expect([...offsets].sort((a, b) => a - b)).toEqual([0, 100, 200, 300]);
    await expect(page.locator("#live-heading")).toBeVisible();
    await expect(page.getByRole("status", { name: "Loading live games" })).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByRole("alert")).toContainText("Could not load the schedule.");
  await expect(page.locator("#live-heading")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(card(page, 401)).toBeVisible();
});

test("only visible cards request scores", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 540 });
  const { url, year } = await setup(page, Array.from({ length: 8 }, (_, i) => fixture(i + 1, -45)));
  const calls = await serveScores(page, year, Array.from({ length: 8 }, (_, i) => view(i + 1)));
  await page.goto(url);
  await expect(card(page, 1)).toContainText("02:18");
  expect(calls.flat()).not.toContain(8);
  await card(page, 8).scrollIntoViewIfNeeded();
  await expect(card(page, 8)).toContainText("02:18");
  // Regrouping confirmed games can change the scroll anchor. Check demand at a known position.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(card(page, 1)).not.toBeInViewport();
  await expect.poll(() => calls.at(-1)).not.toContain(1);
});

async function stubEvents(page) {
  await page.addInitScript(() => {
    window.feeds = [];
    window.EventSource = class extends EventTarget {
      constructor(url) {
        super();
        this.url = url;
        this.closed = false;
        window.feeds.push(this);
      }
      close() { this.closed = true; }
    };
    window.sendGame = (game, from) => {
      const data = JSON.stringify({ game, from });
      window.feeds.at(-1).dispatchEvent(new MessageEvent(from ? "update" : "snapshot", { data }));
    };
  });
}

async function send(page, year, item, from = 0) {
  const game = { data: {}, sources: {}, ...item, key: `E${year}:${item.code}` };
  await page.evaluate(({ game, from }) => window.sendGame(game, from), { game, from });
}

const board = page => page.getByRole("region", { name: "Game scoreboard" });
const active = page => page.evaluate(() => window.feeds.filter(f => !f.closed).map(f => f.url));

test("source health observes failure and recovery without changing demand", async ({ page }) => {
  await stubEvents(page);
  const { url, requests } = await setup(page);
  await page.goto(url + "?replay=1");
  const toggle = page.getByText("Source health", { exact: true });
  await toggle.click();
  const header = page.getByRole("region", { name: "Header", exact: true });
  const plays = page.getByRole("region", { name: "PlaybyPlay" });
  const slider = page.getByLabel("Replay position");
  const scoreboard = page.getByRole("region", { name: "Replay scoreboard" });
  const seek = seconds => slider.evaluate((input, s) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    set.call(input, Number(input.min) + s * 1000);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, seconds);
  await seek(3);
  await expect(header).toContainText("OK");
  const valid = header.locator("dd").nth(1);
  const good = await valid.innerText();
  await seek(6);
  await expect(header).toContainText("error");
  await expect(scoreboard).toContainText("Live");
  await expect(scoreboard).not.toContainText("Last");
  await expect(valid).toHaveText(good);
  await expect(header).toContainText("1 of 3");
  await expect(header.locator("dd").nth(4)).toHaveText("-");
  await expect(plays).toContainText("OK");
  await seek(9);
  await expect(header).toContainText("OK");
  await expect(valid).not.toHaveText(good);
  await toggle.click();
  // No recorded event at expiry. Seeking within a gap must still age the last score.
  const data = { TeamA: "Home", TeamB: "Away", ScoreA: 18, ScoreB: 12, Live: true,
    Quarter: "", RemainingPartialTime: "00:00", GameTime: "20:00" };
  const recording = { season: "E2026", game: "9", events: [
    { at: 1000, endpoint: "header", httpStatus: 200, data },
    { at: 61000, endpoint: "header", httpStatus: 200, data: { ...data, ScoreA: 20, Quarter: "3", RemainingPartialTime: "09:50" } },
    { at: 62000, endpoint: "header", httpStatus: 403 },
  ] };
  await page.getByLabel(/Local recording/).setInputFiles({
    name: "gap.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(recording)),
  });
  await expect(scoreboard).toContainText("Halftime");
  await seek(46);
  await expect(scoreboard).toContainText("Last score");
  await expect(scoreboard).toContainText("18–12");
  await seek(60);
  await expect(scoreboard).toContainText("Live");
  await expect(scoreboard).toContainText("20–12");
  await seek(61);
  await expect(scoreboard).toContainText("Last score");
  await seek(44);
  await expect(scoreboard).toContainText("Live");
  expect(requests).toEqual([]);
  expect(await active(page)).toEqual([]);
});

test("open, correct, reload and leave a game at its canonical address", async ({ page }) => {
  await stubEvents(page);
  const { url, year, requests } = await setup(page, [fixture(11, -60)]);
  await serveScores(page, year, [view(11)]);
  await page.goto(url);
  await expect(card(page, 11)).toContainText("02:18");
  await card(page, 11).click();
  const address = `/${year}/games/real-madrid-vs-olympiacos-11`;
  await expect(page).toHaveURL(address);
  const endpoint = api + `/live/games/${year}/11/events`;
  await expect.poll(() => active(page)).toEqual([endpoint]);
  await send(page, year, view(11, { score: [102, 99], period: "OT1" }));
  await expect(board(page)).toContainText("102–99");
  await expect(board(page)).toContainText("OT1");
  const health = page.getByText("Source health", { exact: true });
  await health.click();
  await expect(page.getByRole("region", { name: "Header", exact: true })).toContainText("waiting");
  await health.click();
  expect(await active(page)).toEqual([endpoint]);
  await send(page, year, view(11, { revision: 2, score: [100, 99], period: "OT1" }), 1);
  await expect(board(page)).toContainText("100–99");
  await page.reload();
  await expect.poll(() => active(page)).toEqual([endpoint]);
  await expect(board(page)).not.toContainText("0–0");
  await send(page, year, view(11, { score: [0, 0] }));
  await expect(board(page)).toContainText("0–0");
  await page.getByRole("link", { name: "Back to Live" }).first().click();
  await expect(page).toHaveURL(url);
  await expect.poll(() => active(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("direct entry waits for the opening and survives an unavailable feed", async ({ page }) => {
  await stubEvents(page);
  const { year } = await setup(page, [fixture(9, 10)]);
  await page.goto(`/${year}/games/9`);
  await expect(board(page)).toContainText("Upcoming");
  await expect(page.getByRole("link", { name: /^Compare .+ and / })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Dashboard" })).toHaveCount(0);
  await expect(page).toHaveURL(/real-madrid-vs-olympiacos-9$/);
  expect(await active(page)).toEqual([]);
  await page.clock.setFixedTime(new Date(Date.parse(now) + 300_000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => active(page)).toHaveLength(1);
  await send(page, year, view(9, { phase: "pregame", score: null }));
  await expect(board(page)).toContainText("Pregame");
  await page.evaluate(() => window.feeds.at(-1).dispatchEvent(new Event("error")));
  await expect(board(page)).toContainText("Pregame");
  await expect(board(page)).not.toContainText(/delayed|Last/);
});

test("postponed, cancelled and unknown games never subscribe", async ({ page }) => {
  await stubEvents(page);
  const { year, requests } = await setup(page, [
    fixture(6, -1, { status: "postponed" }), fixture(7, -1, { status: "cancelled" }),
  ]);
  for (const [id, label] of [[6, "Postponed"], [7, "Cancelled"], [8, "Game not found."]]) {
    await page.goto(`/${year}/games/${id}`);
    await expect(page.getByText(label, { exact: true })).toBeVisible();
    expect(await active(page)).toEqual([]);
  }
  expect(requests).toEqual([]);
});

test("Back and Forward restore the keyed card after regrouping, then switch streams", async ({ page }) => {
  await stubEvents(page);
  const { year, url } = await setup(page, [fixture(1, -10), fixture(2, -5)]);
  const scores = [view(1), view(2)];
  await serveScores(page, year, scores);
  await page.goto(url);
  await expect(card(page, 2)).toContainText("02:18");
  await card(page, 2).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => active(page)).toHaveLength(1);
  scores[0] = view(1, { phase: "final", done: true });
  await page.goBack();
  await expect(card(page, 1)).toContainText("Final");
  await expect(card(page, 2)).toBeFocused();
  await page.goForward();
  await expect.poll(() => active(page)).toEqual([api + `/live/games/${year}/2/events`]);
  await page.getByRole("link", { name: "Back to Live" }).first().click();
  await expect(card(page, 2)).toBeFocused();
  await card(page, 1).click();
  await expect.poll(() => active(page)).toEqual([api + `/live/games/${year}/1/events`]);
});

test("Back falls back to the list heading when the previous day is gone", async ({ page }) => {
  await stubEvents(page);
  const { url } = await setup(page, [fixture(1, 60)]);
  await page.goto(url);
  await card(page, 1).click();
  await expect(board(page)).toBeVisible();
  await page.clock.setFixedTime(new Date(Date.parse(now) + 2 * 86400_000));
  await page.goBack();
  await expect(page.locator("#live-heading")).toBeFocused();
});

test("compact score follows the shared stream and returns keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await stubEvents(page);
  const { year } = await setup(page, [fixture(2, -90)]);
  await page.goto(`/${year}/games/2`);
  await expect.poll(() => active(page)).toHaveLength(1);
  await send(page, year, view(2));
  const mini = page.getByRole("button", { name: /Back to the scoreboard/ });
  await expect(mini).toHaveCount(0);
  // The canonical path change scrolls to the top. Wait for it and the score before scrolling away.
  await expect(page).toHaveURL(/real-madrid-vs-olympiacos-2$/);
  await expect(board(page)).toContainText("85–82");
  // Keep the scroll distance stable across the desktop and mobile layouts.
  await page.addStyleTag({ content: "#main-content { min-height: 2200px; }" });
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect(mini).toBeVisible();
  await send(page, year, view(2, { revision: 2, score: [108, 110], period: "OT2" }), 1);
  await expect(mini).toContainText("108 – 110");
  for (const width of [320, 640, 768, 1024, 390]) {
    await page.setViewportSize({ width, height: 700 });
    if (width >= 1024) await expect(mini).toHaveCount(0);
    else {
      await expect(mini).toBeVisible();
      expect((await mini.boundingBox()).y).toBe((await page.locator(".app-nav").boundingBox()).height);
    }
  }
  await mini.focus();
  await page.keyboard.press("Enter");
  await expect(board(page)).toBeFocused();
  await expect(board(page)).toBeInViewport();
  await expect(mini).toHaveCount(0);
  expect(await page.evaluate(() => window.feeds.length)).toBe(1);
});

for (const theme of ["dark-euroleague", "light-euroleague"]) {
  test(`keyboard replay and diagnostics in ${theme}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(value => localStorage.setItem("euroleague-theme", value), theme);
    const { url, requests } = await setup(page);
    await page.goto(url + "?replay=1");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const tip = page.getByRole("button", { name: "Tip-off" });
    await tip.focus();
    await page.keyboard.press("Enter");
    await expect(tip).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const toggle = page.getByText("Source health", { exact: true });
    await expect(toggle).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "Header", exact: true })).toContainText("OK");
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 639, 640, 1023, 1024, 1440]) {
      await page.setViewportSize({ width, height: 1100 });
      await page.evaluate(() => window.scrollTo(0, 0));
      const overflows = () => page.evaluate(() => [document.documentElement,
        ...document.querySelectorAll("details[open], section[aria-label]"),
      ].some(node => node.scrollWidth > node.clientWidth + 1));
      await expect.poll(overflows, String(width)).toBeFalsy();
      await page.screenshot({ path: info.outputPath(`lab-${width}.png`) });
    }
    expect(requests).toEqual([]);
  });

  test(`responsive Live in ${theme}`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(value => localStorage.setItem("euroleague-theme", value), theme);
    await stubEvents(page);
    const game = fixture(1, -100, {
      localTeam: team("Anadolu Efes Istanbul", "EFS"),
      roadTeam: team("Partizan Mozzart Bet Belgrade", "PAR"),
    });
    const { year, url } = await setup(page, [
      game, fixture(2, -50), fixture(3, 120), fixture(5, 180),
      fixture(6, -200, { played: true, localScore: 80, roadScore: 94 }),
    ]);
    const overtime = view(1, { period: "OT2", score: [108, 110] });
    await serveScores(page, year, [overtime, view(2)]);
    await page.goto(url);
    await expect(card(page, 1)).toContainText("108–110");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const screen of ["list", "game"]) {
      if (screen === "game") {
        await card(page, 1).click();
        await expect.poll(() => active(page)).toHaveLength(1);
        await send(page, year, overtime);
        await expect(board(page)).toContainText("OT2");
      }
      for (const width of [320, 390, 640, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 950 });
        await page.evaluate(() => document.fonts.ready);
        const overflow = () => page.evaluate(() => [
          document.documentElement, ...document.querySelectorAll("[data-live-card], [aria-label='Game scoreboard']"),
        ].some(node => node.scrollWidth > node.clientWidth + 1));
        await expect.poll(overflow, `${screen} at ${width}px`).toBeFalsy();
        await page.screenshot({ path: testInfo.outputPath(`${screen}-${width}.png`) });
      }
    }
  });
}

test("later schedule pages include published results and schedule changes without demand", async ({ page }) => {
  const games = Array.from({ length: 100 }, (_, index) => fixture(index + 1, -1440, { played: true }));
  games.push(fixture(101, -120, { played: true, status: "completed", localScore: 91, roadScore: 68 }));
  games.push(fixture(102, 10, { status: "postponed" }));
  const { url, requests } = await setup(page, games);
  await page.goto(url);
  await expect(card(page, 101)).toContainText("91–68");
  await expect(card(page, 102)).toContainText("Postponed");
  await expect(page.getByRole("heading", { name: "Upcoming round" })).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("direct published game keeps the normal report and Games return", async ({ page }) => {
  const { seasonCode } = await (await page.request.get(api + "/seasons/default")).json();
  const year = seasonCode.slice(-4);
  const { games } = await (await page.request.get(api + `/seasons/${year}/games?status=played&limit=1`)).json();
  test.skip(!games.length, "No current season report has been published in the local fixture");
  await stubEvents(page);
  const calls = [];
  await page.route("**/api/live**", route => {
    calls.push(route.request().url());
    return route.fulfill({ status: 503 });
  });
  await page.route(/^https?:\/\/(?!localhost:)/, route => route.abort());
  await page.goto(`/${year}/games/${games[0].gameCode}`);
  await expect(page.getByRole("tab", { name: "Box score" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to Games" }).first()).toHaveAttribute("href", new RegExp(`/${year}/games[?].*round=`));
  await expect(board(page)).toHaveCount(0);
  expect(await active(page)).toEqual([]);
  expect(calls).toEqual([]);
});

for (const width of [390, 1024]) {
  test(`Live navigation opens the native list at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    // Home also loads real results, so this game needs a code that none of them uses.
    const { year, url, requests } = await setup(page, [fixture(9001, 60)]);
    await page.goto(`/${year}/home`);
    if (width < 640) await page.getByRole("button", { name: "Menu", exact: true }).click();
    const live = page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Live", exact: true });
    await expect(live).toHaveAttribute("href", url);
    await live.click();
    await expect(page).toHaveURL(url);
    await expect(card(page, 9001)).toContainText("Upcoming");
    expect(requests).toEqual([]);
    await page.goBack();
    await expect(page).toHaveURL(`/${year}/home`);
  });
}

function analysisData() {
  const header = {
    home: "Real Madrid", away: "Olympiacos", homeCode: "RMB", awayCode: "OLY", tvCodes: ["RMB", "OLY"],
    score: [2, 0], period: "Q1", clock: "09:22", elapsed: "00:38", live: true,
    venue: "Madrid Arena", round: "13", date: "03/12/2026", competition: "EuroLeague", phase: "Regular Season",
    hour: "18:00", coaches: ["Home Coach", "Away Coach"], referees: ["Referee One"], attendance: 5200,
    fouls: [1, 0], timeouts: [0, 0],
  };
  const boxscore = [header.home, header.away].map((name, i) => {
    const players = Array.from({ length: 5 }, (_, n) => ({
      id: String(i * 5 + n + 1), name: `PLAYER, ${i ? "Away" : "Home"}${n}`, number: String(n + 1),
      minutes: "00:38", starter: true, playing: true, points: i || n ? 0 : 2, rebounds: 0,
      offRebounds: 0, defRebounds: 0, assists: 0, steals: 0, blocks: 0, blocksAgainst: 0,
      turnovers: 0, foulsCommitted: 0, foulsDrawn: 0, pir: i || n ? 0 : 2, plusMinus: i ? -2 : 2,
      two: i || n ? "0/0" : "1/1", three: "0/0", ft: "0/0",
    }));
    return { name, players, totals: { ...players[0], name: "Total", minutes: "03:10" }, quarters: { Quarter1: i ? 0 : 2 } };
  });
  const basket = { id: "1", order: 1, period: "Q1", clock: "09:22", team: "RMB",
    player: boxscore[0].players[0].name, playerId: "1", description: "Two Pointer", type: "2FGM", score: [2, 0] };
  return { header, boxscore, playbyplay: { plays: [basket], actualPeriod: 1, ended: false },
    points: [{ id: "1", team: "RMB", player: basket.player, action: "2FGM", x: 42, y: 92, minute: 1, clock: basket.clock, points: 2 }],
    evolution: { minutes: [0, 1], home: [0, 2], away: [0, 0] } };
}

async function openAnalysis(page, tab = "dashboard", data = analysisData()) {
  await stubEvents(page);
  const { year } = await setup(page, [fixture(1, -60)]);
  await page.goto(`/${year}/games/1?tab=${tab}`);
  await expect.poll(() => active(page)).toHaveLength(1);
  await send(page, year, view(1, { data, score: data.header?.score ?? [2, 0], period: data.header?.period ?? "Q1" }));
  return year;
}

test("an interrupted detail keeps its score, stats and controls until it recovers", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await stubEvents(page);
  const { year, url } = await setup(page, [fixture(1, -20), fixture(2, -20)]);
  const early = { score: [10, 6], period: "Q1", clock: "05:10" };
  const list = [view(1, early), view(2, { ...early, score: [0, 0] })];
  const requests = await serveScores(page, year, list);
  const reports = [];
  await page.route(`**/api/seasons/${year}/games/1`, route => { reports.push(route); }, { times: 2 });
  await page.goto(url);
  await expect(card(page, 1)).toContainText("05:10");
  const polls = requests.length;
  await card(page, 1).click();
  const score = board(page).locator('[aria-live="polite"][aria-atomic="true"]');
  // No live demand while the warehouse checks whether a report is available.
  await expect.poll(() => reports.length).toBe(1);
  await expect(score).toHaveText("10–6");
  await expect(board(page)).toContainText("Q1 · 05:10");
  await expect(board(page)).toContainText("Real Madrid");
  await page.screenshot({ path: info.outputPath("waiting-for-report.png") });
  await reports[0].fulfill({ status: 503 });
  await expect(page.getByRole("alert")).toContainText("Could not load this game.");
  await expect(score).toHaveText("10–6");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.poll(() => reports.length).toBe(2);
  await expect(score).toHaveText("10–6");
  await expect(board(page)).toContainText("Q1 · 05:10");
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
  expect(requests).toHaveLength(polls);
  await reports[1].fallback();
  // The score stays in place as the stream opens and missing stats read as loading.
  await expect(score).toHaveText("10–6");
  await expect(board(page)).toContainText("Q1 · 05:10");
  await expect(page.getByText("Loading game stats…")).toBeVisible();
  await expect(board(page)).not.toContainText("Last");
  await expect.poll(() => active(page)).toHaveLength(1);
  const at = ms => new Date(Date.parse(now) + ms).toISOString();
  const sources = ms => Object.fromEntries(["header", "boxscore", "playbyplay", "points", "evolution"]
    .map(name => [name, { status: "ok", validAt: at(ms), changedAt: at(ms) }]));
  const data = analysisData();
  const total = points => data.boxscore.forEach((side, i) => { side.totals.points = points[i]; });
  data.header.score = [10, 6];
  total([8, 6]);
  await send(page, year, view(1, { ...early, data, sources: sources(0) }));
  await openTab(page, "Box score");
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const table = page.getByRole("table", { name: "Real Madrid box score" });
  await expect(table).toContainText("TS%");
  // Box and Header are seconds apart here, so a basket is not a delay.
  await expect(page.getByText(/delayed/)).toHaveCount(0);
  await page.addStyleTag({ content: "#main-content { min-height: 2200px; }" });
  await page.evaluate(() => window.scrollTo(0, 900));
  const mini = page.getByRole("button", { name: /Back to the scoreboard/ });
  await expect(mini).toContainText("Q1 · 05:10");
  await page.screenshot({ path: info.outputPath("score-before.png") });
  const kept = async () => {
    await expect(score).toHaveText("10–6");
    await expect(board(page)).toContainText("Q1 · 05:10");
    await expect(table).toContainText("TS%");
    expect(await page.evaluate(() => window.scrollY)).toBe(900);
  };
  await page.evaluate(() => window.feeds.at(-1).dispatchEvent(new Event("error")));
  await kept();
  await expect(board(page)).not.toContainText("Last");
  await expect.poll(() => page.evaluate(() => window.feeds.length)).toBe(2);
  // The next server has not read the game yet.
  await send(page, year, view(1, { phase: "waiting", score: null, period: null, clock: null, validAt: null, delayed: true }));
  await kept();
  await expect(board(page)).not.toContainText("Last");
  await page.clock.setFixedTime(new Date(at(46_000)));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(board(page)).toContainText("Last score");
  await expect(board(page).locator(`time[datetime="${now}"]`)).toHaveText(/19:00|0?7:00/);
  await expect(mini).toContainText("Last · Q1 · 05:10");
  await page.screenshot({ path: info.outputPath("score-held.png") });
  await kept();
  // Header recovers first. The late box score is noted beside its own figures only.
  const next = { score: [17, 13], period: "Q1", clock: "03:42", validAt: at(47_000) };
  await send(page, year, view(1, { ...next, revision: 2, sources: { header: sources(47_000).header } }), 1);
  await expect(score).toHaveText("17–13");
  await expect(board(page)).toContainText("Q1 · 03:42");
  await expect(mini).toContainText("Q1 · 03:42");
  await page.screenshot({ path: info.outputPath("score-recovered.png") });
  await expect(board(page)).not.toContainText("Last");
  await expect(page.getByRole("tabpanel").getByText(/Box score updates delayed/)).toBeVisible();
  await expect(table).toContainText("TS%");
  total([15, 13]);
  await send(page, year, view(1, { ...next, score: [15, 13], validAt: at(48_000), revision: 3, data, sources: sources(48_000) }), 2);
  await expect(score).toHaveText("15–13");
  await expect(page.getByText(/delayed/)).toHaveCount(0);
  expect(await active(page)).toHaveLength(1);
  // Another game starts from its own score, never this one's figures.
  list[1].validAt = at(48_000);
  await page.getByRole("link", { name: "Back to Live" }).first().click();
  await expect.poll(() => active(page)).toHaveLength(0);
  await card(page, 2).click();
  await expect(score).toHaveText("0–0");
  await expect(page.getByText("Loading game stats…")).toBeVisible();
  await expect(table).toHaveCount(0);
});

test("each stats panel waits for its own feed and a confirmed empty feed reads as empty", async ({ page }) => {
  const { header, ...stats } = analysisData();
  header.score = [10, 6];
  const failed = name => [name, { status: "error", validAt: null }];
  const year = await openAnalysis(page, "dashboard", { header });
  const panel = page.getByRole("tabpanel");
  const scored = { score: [10, 6] };
  await expect(panel).toContainText("Loading box score…");
  await send(page, year, view(1, { ...scored, revision: 2, data: { header }, sources: Object.fromEntries(Object.keys(stats).map(failed)) }), 1);
  for (const label of ["box score", "play-by-play", "score evolution", "shots"]) await expect(panel).toContainText(`Waiting for ${label}.`);
  await expect(panel).not.toContainText(/No key plays|Shots appear|delayed/);
  await expect(panel.getByTestId("shooting-court")).toHaveCount(0);
  await expect(board(page)).toContainText("10–6");
  const tab = name => openTab(page, name);
  for (const [name, text] of [["Box score", "Waiting for box score."], ["Game flow", "Waiting for play-by-play."],
    ["Shooting", "Waiting for shots."], ["Overview", "Madrid Arena"]]) {
    await tab(name);
    await expect(panel).toContainText(text);
  }
  await expect(panel).not.toContainText("Appears once the game starts");
  await tab("Dashboard");
  // The plays answer with a valid empty list. The box score arrives while shots still wait.
  await send(page, year, view(1, { ...scored, revision: 3, data: { header, boxscore: stats.boxscore, playbyplay: { plays: [], actualPeriod: 1 } },
    sources: Object.fromEntries([failed("points"), failed("evolution")]) }), 2);
  await expect(panel).toContainText("No key plays received yet.");
  await expect(panel.getByTestId("leaders")).toContainText("Player");
  await expect(panel).toContainText("Waiting for shots.");
  // Collection has ended, so nothing is still on its way.
  await send(page, year, view(1, { ...scored, revision: 4, done: true, data: { header, boxscore: stats.boxscore } }), 3);
  await expect(panel).toContainText("Shots unavailable.");
  await expect(panel).not.toContainText(/Waiting|Loading/);
});

test("a halted game keeps its last score and clock without a live count or open stream", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await stubEvents(page);
  const { year, url } = await setup(page, [fixture(1, -60)]);
  const situation = { score: [42, 40], period: "Q3", clock: "09:02", elapsed: "20:58" };
  const scores = [view(1, situation)];
  const calls = await serveScores(page, year, scores);
  // Leave and return to the tab without moving the clock.
  const revisit = () => page.evaluate(async () => {
    for (const hidden of [true, false, true, false]) {
      Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise(done => setTimeout(done));
    }
    delete document.hidden;
  });
  await page.goto(url);
  await expect(card(page, 1)).toContainText("Q3 · 09:02");
  await card(page, 1).click();
  await expect.poll(() => active(page)).toHaveLength(1);
  const data = analysisData();
  Object.assign(data.header, situation);
  data.boxscore.forEach((side, i) => { side.totals.points = situation.score[i]; });
  await send(page, year, view(1, { ...situation, data }));
  await openTab(page, "Overview");
  await expect(page.getByTestId("overview-status")).toHaveText("Q3 · 09:02");
  scores[0] = view(1, { ...situation, revision: 2, status: "halted", delayed: true, done: true });
  await send(page, year, { ...scores[0], data }, 1);
  await expect.poll(() => active(page)).toEqual([]);
  await expect(board(page)).toContainText("Last score");
  await expect(board(page)).toContainText("42–40");
  await expect(board(page)).toContainText("Q3 · 09:02");
  await expect(board(page).getByText(/Last updated/)).toHaveCount(1);
  await expect(page.getByTestId("overview-status")).toHaveText("Last · Q3 · 09:02");
  await revisit();
  await expect(board(page)).toContainText("42–40");
  expect(await page.evaluate(() => window.feeds.length)).toBe(1);
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect(page.locator("[data-pinned-score]")).toContainText("Last · Q3 · 09:02");
  await page.locator("[data-pinned-score]").click();
  await expect(board(page)).toBeInViewport();
  await page.screenshot({ path: info.outputPath("halted-game.png") });
  await page.getByRole("link", { name: "Back to Live" }).first().click();
  await expect(card(page, 1)).toContainText("Last score");
  await expect(card(page, 1)).toContainText("42–40");
  await expect(card(page, 1)).not.toContainText("09:02");
  await expect(page.locator("[data-live-count]")).toHaveCount(0);
  await expect.poll(() => calls.length).toBe(2);
  await revisit();
  await expect(card(page, 1)).toContainText("42–40");
  expect(calls).toHaveLength(2);
  expect(await page.evaluate(() => window.feeds.length)).toBe(1);
});

test("a game halted before tip-off reads as not started until its start has passed", async ({ page }) => {
  await stubEvents(page);
  const { year } = await setup(page, [fixture(1, 3)]);
  await page.goto(`/${year}/games/1?tab=overview`);
  await expect.poll(() => active(page)).toHaveLength(1);
  const data = analysisData();
  Object.assign(data.header, { score: [0, 0], period: "", clock: "00:00", elapsed: "00:00" });
  await send(page, year, view(1, { status: "halted", done: true, delayed: true, phase: "pregame", score: [0, 0], period: "", clock: "00:00",
    data: { header: data.header } }));
  await expect(page.getByTestId("overview-status")).toHaveText("Not started");
  await expect(board(page)).toContainText("Pregame");
  await page.clock.setFixedTime(new Date(Date.parse(now) + 240_000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  // The board and Overview agree, also about not knowing.
  await expect(board(page)).toContainText("Awaiting result");
  await expect(page.getByTestId("overview-status")).toHaveText("Awaiting result");
  await expect(page.getByTestId("overview")).not.toContainText(/Tip-off any moment|Last/);
});

test("a game that ends without any stats does not keep waiting", async ({ page }) => {
  await stubEvents(page);
  const { year } = await setup(page, [fixture(1, -60)]);
  await page.goto(`/${year}/games/1`);
  await expect.poll(() => active(page)).toHaveLength(1);
  await expect(page.getByText("Loading game stats…")).toBeVisible();
  await send(page, year, view(1, { done: true, delayed: true, phase: "waiting", score: null, validAt: null }));
  await expect(page.getByText("Game stats unavailable.")).toBeVisible();
  await expect.poll(() => active(page)).toHaveLength(0);
});

async function openTab(page, name) {
  const trigger = page.getByRole("button", { name: "Game views" });
  if (await trigger.isVisible()) await trigger.click();
  await page.getByRole("tab", { name, exact: true }).click();
}
const after = ms => new Date(Date.parse(now) + ms).toISOString();
async function expireAt(page, ms) {
  await page.clock.setFixedTime(new Date(after(ms)));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
}

test("stats that arrive before the Header show for the right team, with or without a Header later", async ({ page }) => {
  await stubEvents(page);
  const { year, url } = await setup(page, [fixture(1, -20), fixture(2, -20)]);
  const early = { score: [2, 0], period: "Q1", clock: "09:22" };
  await serveScores(page, year, [view(1, early)]);
  await page.goto(url);
  await expect(card(page, 1)).toContainText("09:22");
  await card(page, 1).click();
  await expect.poll(() => active(page)).toHaveLength(1);
  const { header, ...stats } = analysisData();
  const unread = { phase: "waiting", score: null, period: null, clock: null, validAt: null, delayed: true };
  await send(page, year, view(1, { ...unread, data: stats }));
  const panel = page.getByRole("tabpanel");
  const recorded = async () => {
    await openTab(page, "Dashboard");
    await expect(panel.getByTestId("event-row")).toContainText("RMB");
    await expect(panel).toContainText("Restricted area1/1100%");
    await expect(panel.locator(".keyplays.side0")).not.toContainText("No key plays");
    await expect(panel.locator(".keyplays.side1")).toContainText("No key plays for this team yet.");
    await openTab(page, "Shooting");
    await expect(panel.getByTestId("shooter-list")).toContainText("1/1");
    await expect(panel).not.toContainText("once shots are recorded");
    await openTab(page, "Rotations");
    await expect(panel.getByTestId("stint").first()).toBeVisible();
    await openTab(page, "Team comparison");
    await expect(panel).toContainText("Four factors");
    await openTab(page, "Overview");
    await expect(panel).not.toContainText(/Tip-off (in|any)|Not started/);
  };
  await recorded();
  await expect(board(page)).toContainText("2–0");
  await expect(panel).toContainText("Loading game details…");
  await send(page, year, view(1, { ...early, revision: 2, data: { ...stats, header } }), 1);
  await expect(panel).toContainText("Madrid Arena");
  await expect(panel).not.toContainText("game details");
  // A feed that has answered with nothing still reads as empty.
  await send(page, year, view(1, { ...early, revision: 3, data: { ...stats, header, points: [] } }), 2);
  await openTab(page, "Shooting");
  await expect(panel).toContainText("appear once shots are recorded");
  // The other game never gets a Header before its collection ends.
  await page.goto(`/${year}/games/2`);
  await expect.poll(() => active(page)).toHaveLength(1);
  await send(page, year, view(2, { ...unread, done: true, data: stats }));
  await recorded();
  await expect(panel).toContainText("Game details unavailable.");
  await expect(panel).not.toContainText(/Waiting|Loading/);
});

test("Overview keeps the live clock when an end play conflicts with a tie", async ({ page }) => {
  const year = await openAnalysis(page, "overview");
  const data = analysisData();
  const situation = { period: "Q4", clock: "00:13", elapsed: "39:47", score: [87, 87] };
  Object.assign(data.header, situation);
  data.playbyplay = { actualPeriod: 4, ended: true, plays: [
    { type: "EG", period: "Q4", clock: "00:00", id: "2", order: 2, description: "End of game" },
  ] };
  await send(page, year, view(1, { ...situation, revision: 2, data }), 1);
  await expect(board(page)).toContainText("87–87");
  await expect(page.getByTestId("overview-status")).toHaveText("Q4 · 00:13");
  await send(page, year, view(1, { ...situation, score: [89, 87], clock: "00:00", phase: "finalizing", revision: 3, data }), 2);
  await expect(page.getByTestId("overview-status")).toHaveText("Finalizing");
});

test("Overview keeps the scoreboard's clock and freshness", async ({ page }) => {
  await stubEvents(page);
  const { year, url } = await setup(page, [fixture(1, -20)]);
  await serveScores(page, year, [view(1, { score: [2, 0], period: "Q1", clock: "08:52" })]);
  await page.goto(url);
  await expect(card(page, 1)).toContainText("08:52");
  await card(page, 1).click();
  await expect.poll(() => active(page)).toHaveLength(1);
  await openTab(page, "Overview");
  // The detail comes from an earlier check with the same score.
  const data = analysisData();
  await send(page, year, view(1, { score: [2, 0], period: "Q1", clock: "09:22", validAt: after(-31_000), data }));
  const status = page.getByTestId("overview-status");
  await expect(page.getByTestId("overview")).toContainText("Madrid Arena");
  await expect(status).toHaveText("Q1 · 08:52");
  await expect(status.locator("i")).toHaveCount(1);
  await expireAt(page, 46_000);
  await expect(board(page)).toContainText("Last score");
  await expect(status).toHaveText("Last · Q1 · 08:52");
  await expect(status.locator("i")).toHaveCount(0);
  await expect(page.getByTestId("overview")).not.toContainText("Last updated");
  const update = (revision, ms, extra, playTime = ms) => {
    Object.assign(data.header, extra);
    return send(page, year, view(1, { score: [2, 0], period: data.header.period, clock: data.header.clock, elapsed: data.header.elapsed,
      revision, validAt: after(ms), data, sources: { playbyplay: { status: "ok", validAt: after(playTime) } } }), revision - 1);
  };
  await update(2, 47_000, { clock: "08:01" });
  await expect(status).toHaveText("Q1 · 08:01");
  await expect(status.locator("i")).toHaveCount(1);
  data.playbyplay.plays.push({ id: "2", order: 2, type: "EP", period: "Q2", clock: "00:00", description: "End of period" });
  await update(3, 48_000, { period: "", clock: "00:00", elapsed: "20:00" });
  await expect(board(page)).toContainText("Halftime");
  await expect(status).toHaveText("Halftime");
  await expireAt(page, 95_000);
  await expect(board(page)).toContainText("Last score");
  await expect(board(page)).toContainText("Halftime");
  await expect(status).toHaveText("Last · Halftime");
  // The Header resumes before the plays, even if another successful read still ends at halftime.
  await update(4, 96_000, { period: "Q3", clock: "09:02", elapsed: "20:58" }, 48_000);
  await expect(board(page)).toContainText("Q3 · 09:02");
  await expect(status).toHaveText("Q3 · 09:02");
  const playNote = page.getByTestId("overview").getByText("Play-by-play updates delayed.");
  await expect(playNote).toBeVisible();
  await update(5, 97_000, { clock: "09:01" });
  await expect(status).toHaveText("Q3 · 09:01");
  await expect(playNote).toHaveCount(0);
  data.playbyplay.plays.push({ id: "3", order: 3, type: "TOUT", period: "Q3", clock: "09:01", team: "RMB", description: "Timeout" });
  await update(6, 98_000, {});
  await expect(status).toHaveText("Q3 · 09:01 · Timeout · RMB");
  await update(7, 145_000, { clock: "08:30" }, 98_000);
  await expect(status).toHaveText("Q3 · 08:30");
  await expect(playNote).toBeVisible();
  await expireAt(page, 192_000);
  await expect(status).toHaveText("Last · Q3 · 08:30");
  await expect(board(page)).toContainText("Last score");
});

test("plays are late only while they stay behind the scoreboard", async ({ page }) => {
  const data = analysisData();
  const year = await openAnalysis(page, "play-by-play", data);
  const [basket] = data.playbyplay.plays;
  const note = page.getByText("Play-by-play updates delayed.");
  const names = ["header", "boxscore", "playbyplay", "points", "evolution"];
  // Every source keeps answering. Only what the plays contain differs.
  const update = (revision, ms, score) => {
    data.header.score = score;
    return send(page, year, view(1, { data, score, period: "Q1", revision, validAt: after(ms),
      sources: Object.fromEntries(names.map(name => [name, { status: "ok", validAt: after(ms) }])) }), revision - 1);
  };
  data.playbyplay.plays = [basket, { ...basket, id: "2", order: 2, clock: "08:10", score: [4, 0] }];
  await update(2, 15_000, [2, 0]);
  await update(3, 75_000, [2, 0]);
  await expect(board(page)).toContainText("2–0");
  await expect(note).toHaveCount(0);
  // The scoreboard overtakes them. The time they spent ahead does not count.
  await update(4, 90_000, [6, 0]);
  await expect(board(page)).toContainText("6–0");
  await expect(note).toHaveCount(0);
  await update(5, 136_000, [6, 0]);
  await expect(note).toHaveCount(1);
  // The same goes for plays that never reached the first basket.
  data.playbyplay.plays = [{ ...basket, type: "BP", score: null }];
  await update(6, 137_000, [6, 0]);
  await expect(note).toHaveCount(0);
  await update(7, 183_000, [6, 0]);
  await expect(note).toHaveCount(1);
});

test("a late box score is noted only beside the figures that use it", async ({ page }) => {
  const data = analysisData();
  const year = await openAnalysis(page, "shooting", data);
  const [basket] = data.playbyplay.plays;
  data.playbyplay.plays.push({ ...basket, id: "2", order: 2, clock: "08:10", score: [4, 0] });
  data.points.push({ ...data.points[0], id: "2", clock: "08:10" });
  data.header.score = [4, 0];
  const names = ["header", "boxscore", "playbyplay", "points", "evolution"];
  const sources = (ms, last) => Object.fromEntries(names.map(name => [name, { status: "ok", validAt: after(last[name] ?? ms) }]));
  // `last` holds the time at which a feed stopped updating.
  const update = (revision, ms, last) => send(page, year, view(1, { data, score: [4, 0], period: "Q1", revision,
    validAt: after(ms), sources: sources(ms, last) }), revision - 1);
  await update(2, 60_000, { boxscore: 0 });
  const note = page.getByText(/Box score updates delayed/);
  const throws = page.getByText("Free throw updates delayed.");
  const twos = page.getByTestId("team-shooting").first().locator('[data-stat="2PT"]');
  // Shooting counts its own shots while the box score is behind.
  await expect(twos).toContainText("2-2");
  await expect(note).toHaveCount(0);
  await expect(throws).toHaveCount(0);
  // Its free throws come from the plays, so late plays need their own note.
  await update(3, 120_000, { boxscore: 0, playbyplay: 60_000 });
  await expect(throws).toHaveCount(1);
  await update(4, 121_000, { boxscore: 0 });
  await expect(throws).toHaveCount(0);
  await openTab(page, "Game flow");
  await expect(page.getByTestId("period-score")).toHaveText("4-0");
  await expect(note).toHaveCount(1);
  await openTab(page, "Play-by-play");
  await expect(note).toHaveCount(0);
  await openTab(page, "Box score");
  await expect(note).toHaveCount(1);
  await openTab(page, "Game flow");
  data.boxscore[0].totals.points = 4;
  data.boxscore[0].totals.two = "2/2";
  // With a current box score the unfiltered totals no longer need the plays.
  await update(5, 180_000, { playbyplay: 121_000 });
  await expect(note).toHaveCount(0);
  await openTab(page, "Shooting");
  await expect(twos).toContainText("2-2");
  await expect(throws).toHaveCount(0);
  await page.getByTestId("shooting-periods").getByRole("button", { name: "Q1", exact: true }).click();
  await expect(throws).toHaveCount(1);
});

test("Shooting counts its own shots before the box score arrives", async ({ page }) => {
  const { header, points, playbyplay } = analysisData();
  await openAnalysis(page, "shooting", { header, points, playbyplay });
  const totals = page.getByTestId("team-shooting").first();
  await expect(totals.locator('[data-stat="2PT"]')).toContainText("1-1");
  await expect(totals.locator('[data-stat="FT"]')).toContainText("0-0");
});

test("an expired score leaves the Live group and its total until it recovers", async ({ page }) => {
  await stubEvents(page);
  const { year, url } = await setup(page, [fixture(1, -20), fixture(2, -20)]);
  const scores = [view(1), view(2)];
  await serveScores(page, year, scores);
  await page.goto(url);
  const heading = name => page.getByRole("heading", { level: 2, name, exact: true });
  const total = group => page.locator("h2").filter({ hasText: group }).locator(".badge");
  const nav = page.locator("[data-live-count]:visible");
  const refresh = () => page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(total("Live")).toHaveText("2");
  await expect(nav).toHaveText("2");
  scores[0].delayed = true;
  await refresh();
  await expect(card(page, 1)).toContainText("Last score");
  await expect(card(page, 1)).toContainText("85–82");
  await expect(card(page, 1)).not.toContainText(/02:18|Delayed|Updated/);
  await expect(total("Live")).toHaveText("1");
  await expect(card(page, 1)).toHaveAccessibleName(/Last score.*85.*82/i);
  await expect(heading("Awaiting update")).toHaveCount(0);
  await expect(total("Today")).toHaveText("1");
  await expect(nav).toHaveText("1");
  Object.assign(scores[0], { delayed: false, validAt: new Date(Date.parse(now) + 15_000).toISOString() });
  await refresh();
  await expect(total("Live")).toHaveText("2");
  await expect(heading("Today")).toHaveCount(0);
  await expect(nav).toHaveText("2");
});

test("native overview counts down without live demand before the window", async ({ page }) => {
  await stubEvents(page);
  const { year } = await setup(page, [fixture(1, 60)]);
  await page.goto(`/${year}/games/1?tab=overview`);
  await expect(page.getByTestId("overview-result")).toBeVisible();
  expect(await active(page)).toHaveLength(0);
});

test("native overview shows the starting five, facts and quarter scores on one stream", async ({ page }) => {
  await openAnalysis(page, "overview");
  const panel = page.getByTestId("overview");
  await expect(panel).toContainText("Madrid Arena");
  await expect(panel).toContainText("Player");
  await expect(panel.getByTestId("overview-timeouts").first()).toBeVisible();
  await expect(panel).toContainText("Q1");
  await openTab(page, "Dashboard");
  await expect(page.getByRole("tabpanel")).toBeFocused();
  expect(await active(page)).toHaveLength(1);
});

test("empty plays keep timeout totals and game fouls until breakdowns arrive", async ({ page }) => {
  const data = analysisData();
  Object.assign(data.header, { period: "Q3", score: [50, 45], timeouts: [2, 1], fouls: [13, 12] });
  data.playbyplay = { actualPeriod: 3, plays: [] };
  const year = await openAnalysis(page, "overview", data);
  const panel = page.getByTestId("overview");
  const timeouts = panel.locator("dt").filter({ hasText: /^Timeouts$/ }).locator("+ dd");
  await expect(timeouts).toHaveText(["2", "1"]);
  await expect(panel.getByTestId("team-incidents")).toHaveText(["13 total", "12 total"]);
  data.header.timeouts = [0, null];
  await send(page, year, view(1, { revision: 2, data, period: "Q3", score: data.header.score }), 1);
  await expect(timeouts).toHaveText(["0", "–"]);

  const updated = analysisData();
  updated.playbyplay.plays.push({ ...updated.playbyplay.plays[0], type: "TOUT", id: "2", order: 2, score: null });
  updated.header.timeouts = [1, 0];
  await send(page, year, view(1, { revision: 3, data: updated, period: "Q1", score: updated.header.score }), 2);
  await expect(panel.getByTestId("overview-timeouts").first()).toContainText("1st half 1/2");
});

test("unattributed shots count once for the team and stay out of player filters", async ({ page }) => {
  const data = analysisData();
  data.points.push({ ...data.points[0], id: "2", player: "", minute: 11, action: "3FGM", points: 3 });
  data.playbyplay.plays = [];
  const year = await openAnalysis(page, "shooting", data);
  const panel = page.getByTestId("shooting-tab");
  const list = panel.getByTestId("shooter-list");
  const team = list.getByRole("button", { name: /All players/ });
  await expect(team).toContainText("2/2");
  const player = list.getByTestId("shooter");
  await expect(player).toHaveCount(1);
  await expect(player).toContainText("1/1");
  await player.click();
  await expect(player).toHaveAttribute("aria-pressed", "true");
  const ft = panel.getByTestId("team-shooting").first().locator('[data-stat="FT"]');
  await expect(ft).toHaveText("-");
  await panel.getByTestId("shooting-periods").getByText("Q2").click();
  await expect(team).toContainText("1/1");
  await expect(player).toContainText("0/0");
  await team.click();
  await expect(team).toHaveAttribute("aria-pressed", "true");
  await expect(ft).toHaveText("-");
  const [basket] = analysisData().playbyplay.plays;
  data.playbyplay.plays = [basket, { ...basket, id: "2", order: 2, period: "Q2", type: "FTM", score: [3, 0] }];
  await send(page, year, view(1, { revision: 2, data, period: "Q2", score: [3, 0] }), 1);
  await expect(ft).toContainText("1-1");
});

test("a local game preview can change tabs and views without opening a live stream", async ({ page }) => {
  await stubEvents(page);
  const { year } = await setup(page, [fixture(1, -20)]);
  await page.route(`**/replays.local/E${year}-1.json`, route => route.fulfill({ json: {
    key: `E${year}:1`,
    frames: [{ at: Date.parse(now), phase: "in-progress", changes: analysisData() }],
  } }));
  await page.goto(`/${year}/games/1?view=live`);
  await expect(board(page)).toContainText("Replay");
  await expect(board(page)).toContainText("2–0");
  await openTab(page, "Shooting");
  await expect(page).toHaveURL(/view=live&tab=shooting/);
  await page.reload();
  await expect(page.getByTestId("shooter-list")).toContainText("1/1");
  // A recording never reads as live, also once its score is pinned.
  await expect(board(page)).toContainText("Replay");
  await expect(board(page).getByText("Live", { exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 500 });
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(page.locator("[data-pinned-score]")).toContainText("Replay · Q1");
  await page.goto(`/${year}/games/1?view=upcoming`);
  await expect(board(page)).toContainText("Upcoming");
  await expect(page.getByRole("tablist", { name: "Live game" })).toHaveCount(0);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

test("dashboard game views use the scoreboard and support keyboard navigation", async ({ page }) => {
  await page.setViewportSize({ width: 1170, height: 800 });
  await openAnalysis(page);
  const trigger = board(page).getByRole("button", { name: "Game views" });
  const choices = page.getByRole("tablist", { name: "Live game" });
  await expect(trigger).toBeVisible();
  await expect(choices).toBeHidden();
  await trigger.click();
  await expect(choices.getByRole("tab")).toHaveCount(8);
  await trigger.click();
  await expect(choices).toBeHidden();
  await trigger.press("Enter");
  await expect(choices.getByRole("tab", { name: "Dashboard" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.press("Space");
  await expect(choices.getByRole("tab", { name: "Dashboard" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/[?]tab=overview/);
  await expect(page.getByRole("tabpanel")).toBeFocused();
  await openTab(page, "Dashboard");
  await expect(trigger).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  await trigger.click();
  await expect(choices).toBeInViewport({ ratio: 1 });
  await choices.getByRole("tab", { name: "Team comparison" }).click();
  await expect(page).toHaveURL(/[?]tab=comparison/);
  expect(await active(page)).toHaveLength(1);
});

test("live baskets briefly mark the scoring club and highlight the new play", async ({ page }) => {
  const data = analysisData();
  const year = await openAnalysis(page, "dashboard", data);
  const gain = board(page).locator(".score-gain");
  await expect(board(page).getByRole("columnheader", { name: "Timeouts left" })).toHaveText("TOUT");
  await expect(gain).toHaveCount(0);
  async function basket(revision, points) {
    const score = [points, 0];
    data.header.score = score;
    data.boxscore[0].players[0].points = points;
    data.boxscore[0].totals.points = points;
    data.boxscore[0].quarters.Quarter1 = points;
    data.playbyplay.plays.push({ ...data.playbyplay.plays[0], id: String(revision), order: revision, score });
    await send(page, year, view(1, { revision, score, period: "Q1", data }), revision - 1);
  }
  await basket(2, 4);
  await expect(gain).toHaveText("+2");
  await expect(page.locator(".top-three .stat-bump")).toHaveText("4");
  await expect(page.locator(".stream [data-fresh]")).toBeInViewport();
  await expect(gain).toHaveCount(0);
  await openTab(page, "Play-by-play");
  await expect(page.getByTestId("pbp-row").first()).toBeVisible();
  await basket(3, 6);
  await expect(gain).toHaveText("+2");
  await expect(page.locator('[data-testid="pbp-row"][data-fresh]')).toBeVisible();
  await send(page, year, view(1, { revision: 4, score: [12, 0], period: "Q1", data }), 3);
  await expect(gain).toHaveCount(0);
});

test("live dashboard fills the window below navigation from compact laptops to 4K", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openAnalysis(page);
  const dashboard = page.getByTestId("dashboard");
  await expect(dashboard.getByRole("region", { name: "Game scoreboard" })).toBeVisible();
  await expect(dashboard.getByTestId("key-plays")).toHaveCount(2);
  await expect(dashboard.getByTestId("shooting-court")).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  const fit = page.getByRole("button", { name: "Fit window" });
  await fit.click();
  for (const [width, height] of [[1366, 768], [1902, 853], [1024, 768], [1366, 640], [2560, 1440], [3440, 1440], [3840, 2160]]) {
    await page.setViewportSize({ width, height });
    await expect(dashboard).toBeInViewport({ ratio: 0.99 });
    const rect = await dashboard.boundingBox();
    expect(rect.y).toBeCloseTo(10, 0);
    expect(rect.height).toBeCloseTo(height - 20, 0);
    await expect(page.locator(".app-nav")).not.toBeInViewport();
    for (const panel of await dashboard.locator(".panel").all()) {
      await expect(panel).toBeInViewport({ ratio: 0.99 });
    }
    for (const panel of await dashboard.locator(".players").all()) {
      expect(await panel.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    }
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.keyboard.press("Home");
  await expect(page.locator(".app-nav")).toBeInViewport({ ratio: 1 });
  await page.mouse.move(685, 300);
  await page.mouse.wheel(0, 145);
  await expect(dashboard).toBeInViewport({ ratio: 0.99 });
  const heights = () => dashboard.getByTestId("shooting-court").evaluateAll(courts => courts.map(c => c.clientHeight));
  const zones = await heights();
  await dashboard.getByRole("button", { name: "Shots", exact: true }).click();
  await expect(dashboard.locator('[data-view="shots"]')).toHaveCount(2);
  await expect(dashboard.locator(".floor .cap .shot-legend")).toHaveCount(2);
  expect(await heights()).toEqual(zones);
  await dashboard.getByRole("button", { name: "Open Box score (OLY)" }).click();
  await expect(page.getByRole("tab", { name: "Box score", includeHidden: true })).toHaveAttribute("aria-selected", "true");
  expect(await active(page)).toHaveLength(1);
});

test("dashboard focus view keeps feed warnings beside the score", async ({ page }) => {
  const year = await openAnalysis(page);
  await page.getByRole("button", { name: "Focus view" }).click();
  await expect(page.locator(".game-dashboard:fullscreen")).toBeVisible();
  await send(page, year, view(1, { revision: 2, score: [2, 0], period: "Q1", data: analysisData(),
    validAt: after(60_000), sources: { points: { status: "ok", validAt: now } } }), 1);
  await expect(page.locator(":fullscreen").getByText("Shot updates delayed.")).toBeInViewport();
  await page.getByRole("button", { name: "Game views" }).click();
  await expect(page.getByRole("tab", { name: "Rotations" })).toBeInViewport();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Exit focus view" }).click();
  await expect(page.locator(".game-dashboard:fullscreen")).toHaveCount(0);
});

test("a scrolled tablet focus view pins the score with its feed warning", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 700 });
  const year = await openAnalysis(page);
  await page.getByRole("button", { name: "Focus view" }).click();
  await expect(page.locator(".game-dashboard:fullscreen")).toBeVisible();
  await send(page, year, view(1, { revision: 2, score: [2, 0], period: "Q1", data: analysisData(),
    validAt: after(60_000), sources: { points: { status: "ok", validAt: now } } }), 1);
  await page.getByTestId("lead-chart").scrollIntoViewIfNeeded();
  const pinned = page.getByRole("button", { name: /Back to the scoreboard/ });
  await expect(pinned).toContainText("Shot updates delayed.");
  expect((await pinned.boundingBox()).y).toBe(0);
  await pinned.click();
  await expect(board(page)).toBeFocused();
  await expect(pinned).toHaveCount(0);
  await expect(page.locator(":fullscreen").getByText("Shot updates delayed.")).toBeInViewport();
});

test("native dashboard links, chart and shot controls work on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await openAnalysis(page);
  const dashboard = page.getByTestId("dashboard");
  const group = name => dashboard.getByRole("group", { name });
  const pick = (name, option) => group(name).getByRole("button", { name: option, exact: true });
  await expect(dashboard.getByRole("heading", { level: 2 })).toHaveText(["Dashboard", "Leaders", "Key plays", "Shooting", "Score evolution"]);
  await expect(board(page)).toContainText("Round 13");
  await expect(board(page)).toContainText("Madrid Arena");
  await expect(board(page)).toContainText("RMB H. Player · Two-pointer made · Q1 09:22");
  await expect(dashboard.getByTestId("event-row")).toHaveCount(1);
  await expect(dashboard.getByTestId("lead-chart")).toBeVisible();
  const court = dashboard.getByTestId("shooting-court");
  const zones = await court.boundingBox();
  await pick("Shooting view", "Shots").click();
  await expect(dashboard.locator('[data-view="shots"]')).toHaveCount(1);
  const shots = await court.boundingBox();
  expect([shots.width, shots.height]).toEqual([zones.width, zones.height]);
  await pick("Shooting team", "OLY").click();
  await expect(pick("Key plays from", "All")).toHaveAttribute("aria-pressed", "true");
  await pick("Key plays from", "RMB").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await dashboard.getByRole("button", { name: "Open Shooting (OLY)" }).click();
  const shooting = page.getByTestId("shooting-team").filter({ visible: true }).first();
  await expect(shooting.getByText("OLY")).toHaveAttribute("aria-pressed", "true");
  await openTab(page, "Dashboard");
  await expect(pick("Shooting team", "OLY")).toHaveAttribute("aria-pressed", "true");
  await expect(pick("Key plays from", "RMB")).toHaveAttribute("aria-pressed", "true");
  await expect(dashboard.locator('[data-view="shots"]')).toHaveCount(1);
  await openTab(page, "Overview");
  await expect(page.getByTestId("starting-five")).toHaveCount(2);
  await expect(page).toHaveURL(/[?]tab=overview/);
  expect(await active(page)).toHaveLength(1);
});

test("the phone play filter finds a quiet team's plays and keeps its choice through updates", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const data = analysisData();
  const [first] = data.playbyplay.plays;
  const basket = (order, team, score) => ({ ...first, id: String(order), order, team, score });
  data.playbyplay.plays = [first, basket(2, "OLY", [2, 2]), ...Array.from({ length: 12 }, (_, i) => basket(i + 3, "RMB", [4 + i * 2, 2]))];
  data.header.score = [26, 2];
  const year = await openAnalysis(page, "dashboard", data);
  const rows = page.getByTestId("key-plays").getByTestId("event-row");
  const pick = name => page.getByRole("group", { name: "Key plays from" }).getByRole("button", { name, exact: true });
  await expect(rows).toHaveCount(5);
  await pick("OLY").click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("2–2");
  await expect(page.locator("[data-fresh]")).toHaveCount(0);
  data.playbyplay.plays.push(basket(15, "OLY", [26, 4]));
  data.header.score = [26, 4];
  await send(page, year, view(1, { revision: 2, score: [26, 4], period: "Q1", data }), 1);
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveAttribute("data-fresh", "true");
  await expect(rows.last()).not.toHaveAttribute("data-fresh");
  await expect(pick("OLY")).toHaveAttribute("aria-pressed", "true");
});

test("phone dashboard focus stays clear of the pinned score and tied leaders open by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const data = analysisData();
  data.boxscore.forEach(side => side.players.slice(0, 2).forEach(player => { player.assists = 1; }));
  await openAnalysis(page, "dashboard", data);
  const pinned = page.getByRole("button", { name: /Back to the scoreboard/ });
  const chart = page.getByTestId("lead-chart");
  await expect(pinned).toHaveCount(0);
  await chart.focus();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(pinned).toHaveCount(1);
  await expect(pinned).toContainText("2 – 0");
  const tie = page.getByRole("button", { name: "2 RMB players tied at 1 AST, including H. Player" });
  for (let i = 0; i < 20 && !await tie.evaluate(el => el === document.activeElement); i++) {
    await page.keyboard.press("Shift+Tab");
    const covered = await page.evaluate(() => {
      const bar = document.querySelector("[data-pinned-score]")?.getBoundingClientRect().bottom ?? 0;
      return document.activeElement.getBoundingClientRect().top < bar && document.activeElement.textContent;
    });
    expect(covered).toBe(false);
  }
  await expect(tie).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Tied RMB leaders for AST" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tie).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await pinned.click();
  await expect(board(page)).toBeFocused();
  await expect(board(page)).toBeInViewport({ ratio: 1 });
  await expect(pinned).toHaveCount(0);
});

test("native box score shows changes, foul trouble, both teams and advanced totals", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  const data = analysisData();
  const year = await openAnalysis(page, "dashboard", data);
  await page.getByRole("button", { name: "Open Box score" }).click();
  const table = page.getByRole("table", { name: "Real Madrid box score" });
  await expect(table).toContainText("Total");
  data.boxscore[0].players[0].foulsCommitted = 4;
  data.boxscore[0].players[0].plusMinus = null;
  await send(page, year, view(1, { data, revision: 2, score: [3, 0] }), 1);
  await expect(table.locator("td.text-warning[data-changed]")).toHaveText("4");
  await expect(table.locator("tbody tr").first().locator("td").last()).toHaveText("-");
  // A basket always reaches one feed first. Only a mismatch that lasts a whole window is a delay.
  const note = page.getByText(/Box score updates delayed/);
  const later = ms => new Date(Date.parse(now) + ms).toISOString();
  await expect(note).toHaveCount(0);
  await send(page, year, view(1, { data, revision: 3, score: [3, 0], validAt: later(46_000) }), 2);
  await expect(note).toBeVisible();
  data.boxscore[0].totals.points = 3;
  await send(page, year, view(1, { data, revision: 4, score: [3, 0], validAt: later(60_000) }), 3);
  await expect(note).toHaveCount(0);
  // The next basket comes long after the box score last changed.
  await send(page, year, view(1, { data, revision: 5, score: [5, 0], validAt: later(200_000) }), 4);
  await expect(board(page)).toContainText("5–0");
  await expect(note).toHaveCount(0);
  await table.getByRole("button", { name: "PTS", exact: true }).click();
  await expect(table.locator('th[aria-sort="descending"]')).toContainText("PTS");
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  await expect(table).toContainText("TS%");
  await page.getByRole("button", { name: "OLY", exact: true }).click();
  await expect(page.getByRole("table", { name: "Olympiacos box score" })).toBeVisible();
  expect(await active(page)).toHaveLength(1);
});

test("advanced usage waits for team and player minutes and distinguishes zero possessions", async ({ page }) => {
  const data = analysisData();
  const { players, totals } = data.boxscore[0];
  totals.minutes = "—";
  totals.two = "1/10";
  players[0].two = "1/2";
  players[0].minutes = "05:00";
  players[1].minutes = "05:00";
  players[2].minutes = "—";
  players[3].minutes = "00:00";
  players[4].minutes = "00:75";
  const year = await openAnalysis(page, "box-score", data);
  await page.getByRole("button", { name: "Advanced", exact: true }).click();
  const table = page.getByRole("table", { name: "Real Madrid box score" });
  const index = await table.getByText("USG%", { exact: true }).evaluate(el => el.closest("th").cellIndex);
  const usage = i => table.locator("tbody tr").nth(i).locator("td").nth(index);
  await expect(usage(0)).toHaveText("-");
  await expect(usage(1)).toHaveText("-");
  totals.minutes = "25:00";
  await send(page, year, view(1, { data, revision: 2 }), 1);
  await expect(usage(0)).toHaveText("20.0");
  await expect(usage(1)).toHaveText("0.0");
  for (const i of [2, 3, 4]) await expect(usage(i)).toHaveText("-");
});

test("native comparison distinguishes missing feeds from reported zeroes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const data = analysisData();
  delete data.playbyplay;
  delete data.points;
  data.boxscore[1].players[1].starter = false;
  const year = await openAnalysis(page, "overview", data);
  await page.getByTestId("full-comparison").click();
  const panel = page.getByTestId("team-comparison");
  await expect(panel).toContainText("Loading play-by-play…");
  await expect(panel).toContainText("Starting lineups unavailable");
  await expect(panel).toContainText("Four factors");
  await send(page, year, view(1, { revision: 2, data: analysisData(), score: [2, 0],
    sources: { shootinggraphic: { status: "error" } } }), 1);
  await expect(panel).toContainText("Some comparison figures are delayed");
  await expect(panel.getByTestId("units")).toContainText("0");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await active(page)).toHaveLength(1);
});

function flowData() {
  const data = analysisData();
  const first = data.playbyplay.plays[0];
  const second = { ...first, id: "2", order: 2, period: "Q2", team: "OLY", player: "SMITH, TOM",
    playerId: "6", type: "3FGM", score: [2, 3], description: "Three Pointer" };
  const third = { ...first, id: "3", order: 3, period: "Q2", clock: "08:54", score: [4, 3] };
  data.playbyplay = { plays: [first, second, third], actualPeriod: 2, ended: false };
  data.header.period = "Q2";
  data.header.score = [4, 3];
  return data;
}

test("play sides use fixture codes before Header and leave unmatched clubs neutral", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 830 });
  const data = flowData();
  const header = data.header;
  delete data.header;
  const year = await openAnalysis(page, "play-by-play", data);
  await page.getByTestId("pbp-filters-button").click();
  await page.getByTestId("pbp-show-select").selectOption("All");
  const rows = page.getByTestId("pbp-row");
  const checkSides = async () => {
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toHaveAttribute("data-side", "home");
    await expect(rows.nth(1)).toHaveAttribute("data-side", "away");
    await expect(rows.nth(2)).toHaveAttribute("data-side", "home");
  };
  await checkSides();
  await expect(page.getByTestId("pbp-chip")).toHaveText(["RMB", "OLY", "RMB"]);
  data.header = { ...header, homeCode: "", awayCode: "", tvCodes: ["MAD", "OLY"] };
  await send(page, year, view(1, { data, revision: 2, score: header.score }), 1);
  await expect(page.getByTestId("pbp-chip")).toHaveText(["MAD", "OLY", "MAD"]);
  await checkSides();
  await page.getByTestId("pbp-team-select").selectOption("RMB");
  await expect(rows).toHaveCount(2);
  await page.getByTestId("pbp-team-select").selectOption("");
  data.header = header;
  await send(page, year, view(1, { data, revision: 3, score: header.score }), 2);
  await expect(page.getByTestId("pbp-chip")).toHaveText(["RMB", "OLY", "RMB"]);
  await checkSides();
  data.playbyplay.plays[1].team = "UNK";
  await send(page, year, view(1, { data, revision: 4, score: header.score }), 3);
  await expect(rows.nth(1)).toHaveAttribute("data-side", "game");
  await expect(rows.nth(1)).toContainText("UNK");
});

test("untimed scoring waits for the clock in game flow and rotations only", async ({ page }) => {
  const data = flowData();
  const second = data.playbyplay.plays[1];
  second.clock = "";
  const year = await openAnalysis(page, "game-flow", data);
  await expect(page.getByText("Waiting for scoring play times.")).toBeVisible();
  await expect(page.getByTestId("flow-strip")).toHaveCount(0);
  await openTab(page, "Rotations");
  await expect(page.getByText("Waiting for scoring and substitution times.")).toBeVisible();
  await expect(page.getByTestId("stint")).toHaveCount(0);
  second.clock = "09:22";
  await send(page, year, view(1, { data, revision: 2, period: "Q2", score: data.header.score }), 1);
  await expect(page.getByTestId("stint").first()).toBeVisible();
  await openTab(page, "Game flow");
  await expect(page.getByTestId("flow-strip")).toContainText("3-0");
});

function scoringSequence() {
  const data = analysisData();
  const [basket] = data.playbyplay.plays;
  const plays = [];
  data.playbyplay.plays = plays;
  function add(home, away, clock, type = "2FGM", team = "RMB") {
    const order = plays.length + 1;
    const score = [home, away];
    plays.push({ ...basket, order, id: String(order), team, score, clock, type, period: data.header.period });
    data.header.score = score;
  }
  return { data, add };
}

test("a scoring run crosses quarters and clears from live feeds when answered", async ({ page }) => {
  const { data, add } = scoringSequence();
  add(0, 2, "09:40", "2FGM", "OLY");
  for (let i = 1; i <= 5; i++) {
    add(3 * i, 3 * i - 1, `0${9 - i}:40`, "3FGM");
    add(3 * i, 3 * i + 2, `0${9 - i}:20`, "3FGM", "OLY");
  }
  add(17, 17, "03:40");
  add(19, 17, "03:00");
  add(21, 17, "02:19");
  const year = await openAnalysis(page, "dashboard", data);
  const home = page.getByTestId("key-plays").first();
  const latest = home.getByTestId("event-row").first();
  const update = revision => send(page, year, view(1, {
    revision, data, score: data.header.score, period: data.header.period,
  }), revision - 1);
  await expect(latest).toContainText("6–0 run");
  add(23, 17, "00:55");
  add(25, 17, "00:42");
  add(27, 17, "00:03");
  await update(2);
  await expect(latest).toContainText("12–0 run");
  data.header.period = "Q2";
  data.playbyplay.actualPeriod = 2;
  add(28, 17, "08:52", "FTM");
  add(29, 17, "08:52", "FTM");
  add(31, 17, "08:05");
  add(32, 17, "07:46", "FTM");
  add(33, 17, "07:46", "FTM");
  await update(3);
  await expect(latest).toContainText("Free throws 2/2");
  await expect(latest.getByTestId("event-tag")).toHaveText(["18–0 run"]);
  add(35, 17, "07:21");
  await update(4);
  await expect(latest).toContainText("20–0 run");
  await expect(home).not.toContainText("18–0 run");
  await expect(board(page)).toContainText("RMB 20–0 run");
  await openTab(page, "Play-by-play");
  const end = page.getByTestId("pbp-row").filter({ hasText: "35–17" });
  await expect(end).toContainText("20–0 run");
  await page.getByTestId("pbp-shows").getByRole("button", { name: "Scoring" }).click();
  await expect(end).toContainText("20–0 run");
  await expect(page.getByTestId("pbp-tag").filter({ visible: true, hasText: "run" })).toHaveText(["20–0 run"]);
  add(35, 19, "07:00", "2FGM", "OLY");
  await update(5);
  await expect(page.getByTestId("pbp-row").first()).toContainText("35–19");
  await expect(page.getByTestId("pbp-tag").filter({ hasText: "run" })).toHaveCount(0);
  await openTab(page, "Dashboard");
  await expect(board(page)).toContainText("35–19");
  await expect(board(page)).not.toContainText("20–0 run");
  await expect(latest).toContainText("35–17");
  await expect(home).not.toContainText("20–0 run");
  await openTab(page, "Game flow");
  await expect(page.getByTestId("flow-strip")).toContainText("20-0");
  await openTab(page, "Team comparison");
  const rows = page.getByTestId("compare-row");
  await expect(rows.filter({ hasText: "Biggest run" }).locator("strong").first()).toHaveText("20");
  await expect(rows.filter({ hasText: "Runs of 6+" }).locator("strong").first()).toHaveText("1");
});

test("a free throw can both take the lead and extend an away run on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 830 });
  const { data, add } = scoringSequence();
  add(2, 0, "09:22");
  add(4, 0, "09:03");
  add(4, 2, "08:50", "2FGM", "OLY");
  add(4, 4, "08:30", "2FGM", "OLY");
  add(4, 5, "08:20", "FTM", "OLY");
  const year = await openAnalysis(page, "dashboard", data);
  const latest = page.getByTestId("key-plays").getByTestId("event-row").first();
  await expect(latest).toContainText("Lead change");
  await expect(latest).toContainText("5–0 run");
  add(4, 6, "08:20", "FTM", "OLY");
  await send(page, year, view(1, { revision: 2, data, score: [4, 6], period: "Q1" }), 1);
  await expect(latest).toContainText("Free throws 2/2");
  await expect(latest).toContainText("Lead change");
  await expect(latest).toContainText("6–0 run");
  await expect(latest).not.toContainText("5–0 run");
  await openTab(page, "Play-by-play");
  await expect(page.getByTestId("pbp-row").first()).toContainText("6–0 run");
  add(5, 6, "08:02", "FTM");
  await send(page, year, view(1, { revision: 3, data, score: [5, 6], period: "Q1" }), 2);
  await expect(board(page)).toContainText("5–6");
  await expect(page.getByTestId("pbp-tag").filter({ hasText: "run" })).toHaveCount(0);
});

for (const theme of ["light-euroleague", "dark-euroleague"]) {
  test(`live play-by-play keeps scoring details across filters in ${theme}`, async ({ page }, info) => {
    await page.addInitScript(value => localStorage.setItem("euroleague-theme", value), theme);
    await page.setViewportSize({ width: 1440, height: 1000 });
    const data = analysisData();
    const [first] = data.playbyplay.plays;
    const plays = [];
    const add = (clock, type, score, description = "", team = "OLY", player = "SMITH, J") => {
      const order = plays.length + 1;
      plays.push({ ...first, id: String(order), order, clock, type, score, description, team, player });
    };
    add("09:40", "3FGM", [3, 0], "", "RMB", "JONES, C");
    add("09:12", "3FGM", [3, 3], "Three Pointer (1/1 - 3 pt)");
    add("09:00", "FTM", [3, 4], "Free Throw (1/1 - 4 pt)");
    add("09:00", "FTM", [3, 5], "Free Throw (2/2 - 5 pt)");
    add("08:52", "2FGA", null, "", "RMB", "JONES, C");
    add("08:49", "TOUT", null, "", "RMB", "");
    data.playbyplay.plays = plays;
    data.header.score = [3, 5];
    const year = await openAnalysis(page, "play-by-play", data);
    const rows = page.getByTestId("pbp-row");
    const badges = rows.getByTestId("pbp-tag").filter({ visible: true });
    await expect(rows).toHaveCount(5);
    await expect(badges).toHaveText(["Timeout", "5–0 run", "Lead change", "Tied"]);
    await expect(rows.first()).toContainText("3–5");
    const update = async revision => {
      data.header.score = plays.filter(p => p.score).at(-1).score;
      await send(page, year, view(1, { revision, data, period: "Q1", clock: plays.at(-1).clock, score: data.header.score }), revision - 1);
    };
    add("08:31", "2FGM", [3, 7], "Two Pointer (1/1 - 7 pt)");
    add("08:31", "AS", null, "Assist (2)", "OLY", "EVANS, K");
    await update(2);
    await expect(rows.first()).toContainText("J. Smith hits a two · assist K. Evans");
    await expect(rows.first()).toContainText("7 pts · 1/1 2PT · 2nd assist");
    await expect(badges).toHaveText(["7–0 run", "Timeout", "Lead change", "Tied"]);
    await expect(page.getByTestId("pbp-pending")).toHaveCount(0);

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      if (width === 390) await page.getByTestId("pbp-filters-button").click();
      for (const show of ["Key moments", "All", "Scoring"]) {
        if (width === 390) await page.getByTestId("pbp-show-select").selectOption(show);
        else await page.getByTestId("pbp-shows").getByRole("button", { name: show, exact: true }).click();
        const scores = page.locator('[data-testid="pbp-row"][data-level="score"]');
        await expect(scores.getByTestId("pbp-centre")).toHaveText([/3–7\+2/, /3–5\+1/, /3–4\+1/, /3–3\+3/, /3–0\+3/]);
        await expect(scores.getByTestId("pbp-tag").filter({ visible: true })).toHaveText(["7–0 run", "Lead change", "Tied"]);
        await expect(scores.nth(1)).toContainText("5 pts · 2/2 FT");
        await expect(scores.nth(3)).toContainText("3 pts · 1/1 3PT");
        await expect(rows).toHaveCount(show === "All" ? 7 : show === "Scoring" ? 5 : 6);
        if (show === "All") await expect(rows.filter({ hasText: "misses" })).not.toContainText("+");
        if (show === "Key moments") {
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          expect(await rows.evaluateAll(nodes => nodes.every(el => el.scrollWidth <= el.clientWidth))).toBe(true);
          await page.screenshot({ path: info.outputPath(`plays-${width}.png`), fullPage: true, animations: "disabled" });
        }
      }
    }
    await page.getByTestId("pbp-show-select").selectOption("Key moments");
    await page.getByTestId("pbp-search").fill("lead change");
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("3–4+1");
    await page.getByTestId("pbp-search").fill("");
    add("08:12", "2FGM", [5, 7], "", "RMB", "JONES, C");
    await update(3);
    await expect(rows.first()).toContainText("5–7+2");
    await expect(badges).toHaveText(["Timeout", "Lead change", "Tied"]);
    add("08:10", "CM", null, "Personal foul (5)");
    add("08:10", "RV", null, "", "RMB", "JONES, C");
    add("08:10", "CCH", null, "", "OLY", "");
    add("08:10", "CMT1", null, "Technical foul (1)", "RMB", "JONES, C");
    await update(4);
    await expect(badges).toHaveText(["Technical", "Challenge", "Fouled out", "Timeout", "Lead change", "Tied"]);
    await expect(rows.nth(2)).toContainText("J. Smith fouls C. Jones");
  });
}

test("a missing basket cannot give three points to a later free throw", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 830 });
  const data = analysisData();
  const first = data.playbyplay.plays[0];
  const two = { ...first, period: "Q2", id: "2", order: 2, score: [4, 0] };
  const free = { ...two, id: "3", order: 3, clock: "09:10", type: "FTM", score: [5, 0] };
  data.header.period = "Q2";
  data.header.score = free.score;
  data.playbyplay = { actualPeriod: 2, plays: [first, free] };
  const year = await openAnalysis(page, "play-by-play", data);
  const row = page.getByTestId("pbp-row").first();
  await expect(row).toContainText("5–0");
  await expect(row).not.toContainText("+");
  await page.getByTestId("pbp-filters-button").click();
  await page.getByTestId("pbp-show-select").selectOption("All");
  await expect(row).toContainText("5–0");
  await expect(row).not.toContainText("+3");
  await expect(row).not.toContainText("5–0 run");
  await expect(page.getByText(/Some plays are missing/)).toBeVisible();
  data.playbyplay.plays = [first, two, free];
  await send(page, year, view(1, { data, revision: 2, period: "Q2", score: free.score }), 1);
  await expect(row).toContainText("+1");
  await expect(row).toContainText("5–0 run");
  await page.getByTestId("pbp-show-select").selectOption("Key moments");
  await expect(row).toContainText("5–0+1");
  await expect(row).toContainText("5–0 run");
  await expect(page.getByText(/Some plays are missing/)).toHaveCount(0);
});

test("delayed assists return to their baskets without splitting later plays at the same clock", async ({ page }) => {
  const data = analysisData();
  const [first] = data.playbyplay.plays;
  const play = (order, clock, type, player, team = "RMB", score = null) => ({
    ...first, period: "Q2", id: String(order), order, clock, type, player, team, score, description: "",
  });
  const plays = [
    first,
    play(2, "04:29", "2FGM", "SHOOTER, A", "RMB", [4, 0]),
    play(3, "02:13", "2FGM", "BRYANT, E", "RMB", [6, 0]),
    play(4, "02:13", "CM", "TUBELIS, A", "OLY"),
    play(5, "04:29", "AS", "SATORANSKY, T"),
    play(6, "02:13", "IN", "BLAZEVIC, M", "OLY"),
    play(7, "02:13", "FTM", "BRYANT, E", "RMB", [7, 0]),
    play(8, "00:42", "2FGM", "GINAT, T", "RMB", [9, 0]),
    play(9, "00:24", "2FGM", "BLAZEVIC, M", "OLY", [9, 2]),
    play(10, "00:24", "AS", "EVANS, K", "OLY"),
    play(11, "", "EP", "", ""),
  ];
  data.playbyplay = { actualPeriod: 2, plays };
  data.header.period = "Q2";
  data.header.score = [9, 2];
  const year = await openAnalysis(page, "play-by-play", data);
  const pick = (group, name) => page.getByTestId(group).getByRole("button", { name, exact: true }).click();
  await expect(page.getByTestId("pbp-row").filter({ hasText: "Satoransky" })).toContainText("A. Shooter hits a two");
  await pick("pbp-shows", "All");
  await pick("pbp-periods", "Q2");
  const rows = page.getByTestId("pbp-row");
  await expect(rows.last()).toContainText("A. Shooter hits a two · assist T. Satoransky");
  plays.push(play(12, "00:42", "AS", "SATORANSKY, T"));
  await send(page, year, view(1, { revision: 2, period: "Q2", score: data.header.score, data }), 1);
  await expect(rows.nth(2)).toContainText("T. Ginat hits a two · assist T. Satoransky");
  await expect(rows.nth(2)).toContainText("9–0+2");
  await expect(rows.getByTestId("pbp-text")).toHaveText([
    /End of Q2/, /Blazevic.*Evans/, /Ginat.*Satoransky/, /free throw/, /In: M. Blazevic/, /Tubelis/, /Bryant/, /Shooter.*Satoransky/,
  ]);
  await page.getByTestId("pbp-order").filter({ visible: true }).click();
  await expect(rows.first()).toContainText("4:29");
  await expect(rows.last()).toContainText("End of Q2");
  await pick("pbp-shows", "Scoring");
  await pick("pbp-teams", "RMB");
  await page.getByTestId("pbp-search").fill("Satoransky");
  await expect(rows).toHaveText([/Shooter.*4:29/, /Ginat.*0:42/]);
  await pick("pbp-shows", "Key moments");
  await expect(rows).toHaveText([/Shooter.*4:29/, /Ginat.*0:42/]);
});

test("native play-by-play combines filters and puts corrected events in their period", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 830 });
  const data = flowData();
  const year = await openAnalysis(page, "play-by-play", data);
  const rows = page.getByTestId("pbp-row");
  await expect(rows.first()).toBeVisible();
  await page.getByTestId("pbp-filters-button").click();
  await page.getByTestId("pbp-show-select").selectOption("All");
  await expect(rows).toHaveCount(3);
  await page.getByTestId("pbp-period-select").selectOption("Q2");
  await page.getByTestId("pbp-team-select").selectOption("OLY");
  await page.getByTestId("pbp-search").fill("smith");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Smith");
  const [first, second, third] = data.playbyplay.plays;
  data.playbyplay.plays = [first, third, { ...second, period: "Q1" }];
  await send(page, year, view(1, { data, revision: 2 }), 1);
  await expect(rows).toHaveCount(0);
  await page.getByTestId("pbp-period-select").selectOption("Q1");
  await expect(rows).toContainText("Smith");
  await expect(page.getByTestId("pbp-period")).toContainText("Q1");
  await page.getByTestId("pbp-order").filter({ visible: true }).click();
  await expect(page.getByTestId("pbp-order").first()).toContainText("Oldest");
  expect(await active(page)).toHaveLength(1);
});

test("late join keeps the cumulative score, filters real gains and restores full history", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 830 });
  const data = analysisData();
  const first = { ...data.playbyplay.plays[0], id: "q3", period: "Q3", clock: "08:00", score: [45, 42] };
  data.playbyplay = { actualPeriod: 3, plays: [first] };
  data.header.period = "Q3";
  data.header.score = first.score;
  for (const team of data.boxscore) team.quarters = {};
  const year = await openAnalysis(page, "play-by-play", data);
  await expect(board(page)).toContainText("45–42");
  await expect(page.getByText(/Some plays are missing/)).toBeVisible();
  await page.getByTestId("pbp-filters-button").click();
  await page.getByTestId("pbp-show-select").selectOption("All");
  const rows = page.getByTestId("pbp-row");
  await expect(rows).toHaveCount(1);
  await expect(rows).not.toContainText("45–0 run");
  await expect(page.getByTestId("pbp-period")).toContainText("Period score unavailable");
  await expect(page.getByTestId("pbp-period")).toContainText("Score now 45–42");
  const previous = { ...first, id: "q2", period: "Q2", clock: "00:02", score: [43, 42] };
  data.playbyplay.plays = [previous, first];
  await send(page, year, view(1, { revision: 2, score: first.score, data }), 1);
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("+2");
  await page.getByTestId("pbp-period-select").selectOption("Q3");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("+2");
  await expect(rows).not.toContainText("45–0 run");
  await openTab(page, "Game flow");
  await expect(page.getByText("Game flow needs the earlier plays.")).toBeVisible();
  await expect(page.getByTestId("flow-strip")).toHaveCount(0);
  await openTab(page, "Rotations");
  await expect(page.getByTestId("rotations")).toBeVisible();
  await expect(page.getByTestId("stint")).toHaveCount(0);
  const full = flowData();
  full.playbyplay.plays.push({ ...first, score: [6, 3] });
  full.playbyplay.actualPeriod = 3;
  full.header.period = "Q3";
  full.header.score = [6, 3];
  await send(page, year, view(1, { revision: 3, data: full, score: [6, 3] }), 2);
  await expect(page.getByText(/Some plays are missing/)).toHaveCount(0);
  await expect(page.getByTestId("stint").first()).toBeVisible();
  await openTab(page, "Game flow");
  await expect(page.getByTestId("lead-tracker")).toBeVisible();
});

test("missing plays stay out of full-game figures while the received ones stay listed", async ({ page }) => {
  const data = flowData();
  const [first, second, third] = data.playbyplay.plays;
  const year = await openAnalysis(page, "dashboard", data);
  const panel = page.getByRole("tabpanel");
  const rows = panel.getByTestId("key-plays").getByTestId("event-row");
  const note = panel.getByText(/Some plays are missing/);
  await expect(rows).toHaveCount(3);
  await expect(panel).toContainText("Biggest lead");
  await expect(note).toHaveCount(0);
  // The scoreboard is final before the last plays arrive.
  const running = structuredClone(data.header);
  const final = { phase: "final", score: [6, 3], period: "Q4", clock: "00:00" };
  Object.assign(data.header, { ...final, live: false });
  await send(page, year, view(1, { ...final, data, revision: 2 }), 1);
  await expect(note).toBeVisible();
  await expect(rows).toHaveCount(3);
  await expect(panel).not.toContainText(/No key plays|Biggest lead/);
  // A correction puts the game back on, now without the play in the middle.
  data.header = running;
  data.playbyplay.plays = [first, third];
  await send(page, year, view(1, { data, revision: 3, period: "Q2", score: [4, 3] }), 2);
  await expect(rows).toHaveCount(2);
  await expect(note).toBeVisible();
  await expect(panel).not.toContainText("Biggest lead");
  await openTab(page, "Overview");
  await expect(panel.getByTestId("team-incidents").first()).not.toContainText("No incidents");
  await openTab(page, "Team comparison");
  await expect(panel).toContainText("Game flow needs the earlier plays.");
  await expect(panel).not.toContainText(/Play-by-play unavailable|Largest lead/);
  data.playbyplay.plays = [first, second, third];
  await send(page, year, view(1, { data, revision: 4, period: "Q2", score: [4, 3] }), 3);
  await expect(panel).toContainText("Largest lead");
  await expect(note).toHaveCount(0);
  await openTab(page, "Dashboard");
  await expect(rows).toHaveCount(3);
});

test("a box score stuck in an earlier quarter leaves unknown quarter points blank", async ({ page }) => {
  const data = analysisData();
  const [basket] = data.playbyplay.plays;
  const plays = [], total = [0, 0];
  // Every point is a free throw, so any score can be reached without a missing play.
  const score = (period, points) => points.forEach((count, side) => {
    for (let i = 0; i < count; i++) {
      total[side]++;
      plays.push({ ...basket, id: String(plays.length), order: plays.length, period, clock: "05:00", team: ["RMB", "OLY"][side], type: "FTM", score: [...total] });
    }
  });
  const box = (...quarters) => data.boxscore.forEach((side, i) => {
    side.quarters = Object.fromEntries([0, 1, 2, 3].map(n => [`Quarter${n + 1}`, quarters[n]?.[i] ?? 0]));
    side.totals.points = quarters.reduce((sum, q) => sum + q[i], 0);
  });
  score("Q1", [20, 18]);
  score("Q2", [10, 9]);
  const early = [...plays];
  score("Q2", [12, 12]);
  score("Q3", [8, 6]);
  // The box score and the plays stopped at 30-27. Halftime was 42-39 and the scoreboard has reached 50-45.
  box([20, 18], [10, 9]);
  Object.assign(data.header, { score: [50, 45], period: "Q3", clock: "07:30", elapsed: "22:30" });
  data.playbyplay = { plays: early, actualPeriod: 2, ended: false };
  const year = await openAnalysis(page, "overview", data);
  const points = page.getByRole("table", { name: "Score by period" }).locator("tbody tr");
  const after = page.getByTestId("running-scores").locator("td");
  const periods = page.getByTestId("period-score");
  const update = revision => send(page, year, view(1, { data, revision, score: [50, 45], period: "Q3", clock: "07:30" }), revision - 1);
  const shows = async (home, away, scores, flow) => {
    await openTab(page, "Overview");
    // Four quarters and the total. Fouls and timeouts follow them.
    for (const [i, cells] of [home, away].entries()) {
      for (const [n, cell] of cells.entries()) await expect(points.nth(i).locator("td").nth(n)).toHaveText(cell);
    }
    await expect(after).toHaveText(scores);
    await openTab(page, "Game flow");
    await expect(periods).toHaveText(flow);
  };
  await shows(["20", "–", "–", "–", "50"], ["18", "–", "–", "–", "45"], ["20–18", "–", "–", "–"], ["20-18"]);
  // The plays go past halftime, so they settle both quarters.
  data.playbyplay = { plays, actualPeriod: 3, ended: false };
  await update(2);
  const known = [["20", "22", "8", "–", "50"], ["18", "21", "6", "–", "45"], ["20–18", "42–39", "50–45", "–"], ["20-18", "22-21", "8-6"]];
  await shows(...known);
  // So does the box score once it catches up, without those plays.
  data.playbyplay = { plays: early, actualPeriod: 2, ended: false };
  box([20, 18], [22, 21], [8, 6]);
  await update(3);
  await shows(...known);
});

test("the lead tracker needs both scores for a period", async ({ page }) => {
  const data = flowData();
  for (const team of data.boxscore) team.quarters = {};
  const year = await openAnalysis(page, "game-flow", data);
  const periods = page.getByTestId("period-score");
  await expect(page.getByTestId("lead-tracker")).toBeVisible();
  await expect(periods).toHaveCount(0);
  data.boxscore[0].quarters.Quarter1 = 2;
  await send(page, year, view(1, { revision: 2, data, score: [4, 3], period: "Q2", clock: "08:52" }), 1);
  await expect(board(page)).toContainText("08:52");
  await expect(periods).toHaveCount(0);
  data.boxscore[1].quarters.Quarter1 = 0;
  await send(page, year, view(1, { revision: 3, data, score: [4, 3], period: "Q2" }), 2);
  await expect(periods).toHaveText(["2-0", "2-3"]);
});

test("a final score waits for the last plays before extending rotations and game flow", async ({ page }) => {
  const data = analysisData();
  const year = await openAnalysis(page, "game-flow", data);
  await expect(page.getByTestId("lead-tracker")).toBeVisible();
  const final = { phase: "final", score: [6, 3], period: "Q4", clock: "00:00" };
  Object.assign(data.header, { ...final, live: false });
  await send(page, year, view(1, { ...final, data, revision: 2, sources: { playbyplay: { status: "error" } } }), 1);
  await expect(board(page)).toContainText("6–3");
  await expect(page.getByText("Waiting for complete play-by-play.")).toBeVisible();
  await expect(page.getByTestId("lead-tracker")).toHaveCount(0);
  await openTab(page, "Rotations");
  await expect(page.getByTestId("rotations")).toBeVisible();
  await expect(page.getByTestId("stint")).toHaveCount(0);
  const plays = flowData().playbyplay.plays;
  plays.push({ ...plays[0], period: "Q3", id: "4", order: 4, score: final.score },
    { ...plays[0], period: "Q4", id: "5", order: 5, type: "EG", clock: "00:00", score: null, team: "" });
  data.playbyplay = { plays, actualPeriod: 4, ended: true };
  await send(page, year, view(1, { ...final, data, revision: 3 }), 2);
  await expect(page.getByTestId("stint").first()).toBeVisible();
  await openTab(page, "Game flow");
  await expect(page.getByTestId("lead-tracker")).toBeVisible();
  await expect(board(page)).toContainText("6–3");
});

test("detail views show the Dashboard's figures in one compact header", async ({ page }) => {
  const data = flowData();
  data.playbyplay.plays.push({ ...data.playbyplay.plays[0], id: "4", order: 4, type: "TOUT", period: "Q2", clock: "08:30", score: null });
  Object.assign(data.header, { period: "Q2", clock: "08:30", score: [4, 3] });
  await page.setViewportSize({ width: 1366, height: 768 });
  const { boxscore, ...early } = data;
  const year = await openAnalysis(page, "overview", early);
  const table = board(page).getByRole("table", { name: "Score by period" });
  // The confirmed score does not wait for the box score.
  await expect(board(page)).toContainText("4–3");
  await expect(table).toHaveCount(0);
  await send(page, year, view(1, { revision: 2, data: { ...early, boxscore }, score: [4, 3], period: "Q2", clock: "08:30" }), 1);
  await openTab(page, "Dashboard");
  await expect(board(page)).toContainText("Q2 · 08:30");
  const figures = await table.innerText();
  const content = page.getByRole("tabpanel");
  for (const name of ["Overview", "Box score", "Game flow", "Rotations", "Team comparison", "Shooting", "Play-by-play"]) {
    await openTab(page, name);
    await expect(board(page).getByRole("heading", { level: 2 })).toHaveText(name);
    await expect(board(page)).toContainText("4–3");
    await expect(board(page)).toContainText("Q2 · 08:30");
    expect(await table.innerText()).toBe(figures);
    await expect(page.getByRole("button", { name: "Game views" })).toHaveCount(1);
    await expect(page.getByRole("tab", { name, exact: true, includeHidden: true })).toHaveAttribute("aria-selected", "true");
  }
  // The view starts in the first screen on a laptop, a phone and a phone on its side.
  for (const [width, height, top] of [[1366, 768, 290], [390, 844, 290], [844, 390, 260]]) {
    await page.setViewportSize({ width, height });
    expect((await content.boundingBox()).y).toBeLessThanOrEqual(top);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(await active(page)).toHaveLength(1);
});

test("switching views deep in the page starts the next one under the pinned score", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  const data = analysisData();
  const [first] = data.playbyplay.plays;
  data.playbyplay.plays = Array.from({ length: 40 }, (_, i) => ({ ...first, id: String(i + 1), order: i + 1, score: [2 + i * 2, 0] }));
  data.header.score = [80, 0];
  const year = await openAnalysis(page, "overview", data);
  const mini = page.getByRole("button", { name: /Back to the scoreboard/ });
  const trigger = page.getByRole("button", { name: "Game views" });
  const scroll = () => page.evaluate(() => window.scrollY);
  const underBar = async name => {
    await expect(mini).toContainText(name);
    const bar = await mini.boundingBox();
    const gap = (await page.getByRole("tabpanel").boundingBox()).y - bar.y - bar.height;
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(16);
  };
  await expect(board(page)).toContainText("80–0");
  await openTab(page, "Play-by-play");
  expect(await scroll()).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 1200));
  await expect(mini).toContainText("80 – 0");
  await expect(trigger).toBeInViewport({ ratio: 1 });
  data.header.score = [82, 0];
  data.playbyplay.plays.push({ ...first, id: "41", order: 41, score: [82, 0] });
  const reading = page.getByTestId("pbp-row").nth(25);
  await expect(reading).toBeInViewport();
  await send(page, year, view(1, { revision: 2, score: [82, 0], period: "Q1", data }), 1);
  await expect(mini).toContainText("82 – 0");
  expect(await scroll()).toBeGreaterThanOrEqual(1200);
  // The keyboard reaches the button from the bar's side of the page and keeps the choice visible.
  await trigger.press("Enter");
  await expect(page.getByRole("tab", { name: "Play-by-play" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await openTab(page, "Team comparison");
  await expect(page.getByRole("tabpanel")).toBeFocused();
  await underBar("Team comparison");
  await openTab(page, "Play-by-play");
  await underBar("Play-by-play");
  // A view too short to reach the bar shows the whole scoreboard instead of half of it.
  await openTab(page, "Box score");
  await expect(mini).toHaveCount(0);
  expect(await scroll()).toBe(0);
  await openTab(page, "Dashboard");
  await expect(mini).toHaveCount(0);
  expect(await scroll()).toBe(0);
  // A Dashboard shortcut far down the page opens the chosen team's view, not the middle of it.
  await page.getByRole("group", { name: "Shooting team" }).getByRole("button", { name: "OLY" }).click();
  await page.getByRole("button", { name: "Open Shooting (OLY)" }).click();
  await underBar("Shooting");
  await expect(page.getByTestId("shooting-team").filter({ visible: true }).first().getByText("OLY")).toHaveAttribute("aria-pressed", "true");
  expect(await active(page)).toHaveLength(1);
});

test("a swiped box score leaves every view one tap away on a touch screen", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: "Europe/Belgrade" });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(now));
  await openAnalysis(page, "box-score");
  const table = page.getByRole("table", { name: "Real Madrid box score" });
  const box = await table.boundingBox();
  const touch = await context.newCDPSession(page);
  const finger = (type, x) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: x ? [{ x, y: box.y + 80 }] : [] });
  for (let i = 0; i < 3; i++) {
    await finger("touchStart", 340);
    for (let x = 320; x >= 40; x -= 20) await finger("touchMove", x);
    // Hold before lifting. After a flick the browser spends the next tap on stopping it, on any button.
    await page.waitForTimeout(200);
    await finger("touchEnd");
  }
  await expect(table.getByRole("columnheader").last()).toBeInViewport();
  await page.getByRole("button", { name: "Game views" }).tap();
  await page.getByRole("tab", { name: "Play-by-play" }).tap();
  await expect(page).toHaveURL(/[?]tab=play-by-play/);
  await expect(page.getByTestId("pbp-row").first()).toBeVisible();
  await context.close();
});

test("native game flow tracks runs, lead changes and corrected overtime across tabs", async ({ page }) => {
  const data = flowData();
  const plays = data.playbyplay.plays;
  plays.push({ ...plays[0], id: "3-buzzer", order: 3, type: "EP", period: "Q3", team: "", clock: "00:00", score: null });
  plays.push({ ...plays[1], id: "4", order: 4, type: "FTM", period: "Q4", clock: "00:03", score: [4, 4] });
  plays.push({ ...plays[0], id: "5", order: 5, period: "OT1", clock: "04:40", score: [6, 4] });
  data.header.period = "OT1";
  data.header.score = [6, 4];
  data.playbyplay.actualPeriod = 5;
  const year = await openAnalysis(page, "dashboard", data);
  await page.getByRole("button", { name: "Open Game flow" }).click();
  const flow = page.getByTestId("game-flow");
  await expect(flow.getByTestId("flow-mark-change")).toHaveCount(2);
  await expect(flow.getByTestId("flow-mark-tie")).toHaveCount(1);
  await expect(flow.getByTestId("flow-strip")).toContainText("3-0");
  const tracker = flow.getByTestId("lead-tracker");
  await tracker.focus();
  await expect(flow.getByTestId("flow-readout")).toContainText("OT1");
  await page.keyboard.press("ArrowLeft");
  await expect(flow.getByTestId("flow-readout")).toContainText("Q4");
  data.playbyplay.plays = plays.slice(0, 3);
  data.header.score = [4, 3];
  data.header.period = "Q2";
  data.playbyplay.actualPeriod = 2;
  await send(page, year, view(1, { revision: 2, data, period: "Q2", score: [4, 3] }), 1);
  await expect(flow.getByTestId("flow-mark-tie")).toHaveCount(0);
  await expect(tracker).not.toContainText("OT1");
  await openTab(page, "Play-by-play");
  await expect(page.getByTestId("pbp-period")).toHaveCount(2);
  expect(await active(page)).toHaveLength(1);
});

test("native shooting filters by team, period and player and explains missing locations", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const data = analysisData();
  const shot = data.points[0];
  data.points.push({ ...shot, id: "2", minute: 41, team: "OLY", player: "SMITH, TOM", clock: "04:40" });
  data.points.push({ ...shot, id: "3", minute: 41, team: "OLY", player: "LEE, ALEX", x: null, y: null });
  await openAnalysis(page, "shooting", data);
  const panel = page.getByTestId("shooting-tab");
  await expect(panel.getByTestId("zone-courts")).toBeVisible();
  await panel.getByTestId("shooting-periods").getByText("OT1").click();
  await panel.getByTestId("shooting-team").filter({ visible: true }).first().getByText("OLY").click();
  await expect(panel).toContainText("1 shot has no recorded location");
  const shooter = panel.getByTestId("shooter").filter({ hasText: "Smith" }).first();
  await shooter.click();
  await expect(shooter).toHaveAttribute("aria-pressed", "true");
  await panel.getByTestId("shooting-switch").getByText("Chart").click();
  const marker = panel.getByTestId("pick-shot").filter({ visible: true });
  await expect(marker).toHaveCount(1);
  await marker.focus();
  await page.keyboard.press("Enter");
  await expect(panel.getByTestId("picked-shot").filter({ visible: true })).toContainText("Smith");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("native rotations rebuild stints and lineup margins and handle missing starters", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const data = analysisData();
  const bench = { ...data.boxscore[0].players[0], id: "11", starter: false, name: "BENCH, SAM" };
  data.boxscore[0].players.push(bench);
  const plays = data.playbyplay.plays;
  const sub = { ...plays[0], order: 2, id: "2", clock: "09:00", type: "OUT", score: null };
  plays.push(sub, { ...sub, id: "3", order: 3, type: "IN", player: bench.name, playerId: bench.id },
    { ...plays[0], id: "4", order: 4, clock: "08:30", player: bench.name, playerId: bench.id, score: [4, 0] });
  const year = await openAnalysis(page, "rotations", data);
  const panel = page.getByTestId("rotations");
  await expect(panel.getByTestId("stint")).toHaveCount(11);
  await expect(panel.getByTestId("lineups").first().getByTestId("lineup")).toHaveCount(2);
  await expect(panel.getByTestId("lineup-pm").first()).toHaveText("+2");
  await panel.getByTestId("rotation-row").filter({ hasText: "Bench" }).getByTestId("stint").focus();
  await expect(panel.getByTestId("stint-detail").first()).toContainText("Q1 09:00");
  await panel.getByTestId("lineup").first().click();
  await expect(panel.getByTestId("lineup-span").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  data.boxscore[0].players[0].starter = false;
  await send(page, year, view(1, { revision: 2, data }), 1);
  await expect(panel).toContainText("Rotations need both starting fives");
  await expect(panel.getByTestId("stint")).toHaveCount(0);
});

test("native retained final survives midnight and reload, then accepts a correction", async ({ page }) => {
  await stubEvents(page);
  const { year } = await setup(page, [fixture(1, -1440)]);
  const requests = [];
  let score = [85, 82];
  await page.route(`**/api/live/games/${year}/1`, route => {
    requests.push(route.request().url());
    return route.fulfill({ json: { ...view(1, { score, done: true, phase: "final" }),
      key: `E${year}:1`, data: analysisData(), sources: {} } });
  });
  await page.goto(`/${year}/games/1?tab=box-score`);
  await expect(board(page)).toContainText("85–82");
  await expect(page.getByTestId("box-table").first()).toBeVisible();
  await expect(page.getByText(/Awaiting the published report/)).toBeVisible();
  score = [83, 82];
  await page.reload();
  await expect(board(page)).toContainText("83–82");
  await expect(page.getByRole("tab", { name: "Box score" })).toHaveAttribute("aria-selected", "true");
  expect(await active(page)).toEqual([]);
  expect(requests).toHaveLength(2);
});

test("native missing and expired snapshots do not start live collection or show a fake final", async ({ page }) => {
  await stubEvents(page);
  const { year, requests } = await setup(page, [fixture(2, -600), fixture(3, -8 * 1440)]);
  await page.goto(`/${year}/games/2`);
  await expect(page.getByText("Could not load the saved game.")).toBeVisible();
  await page.route(`**/api/live/games/${year}/2`, route => route.fulfill({ status: 404 }));
  await page.getByRole("button", { name: "Retry saved game" }).click();
  await expect(page.getByText(/No saved result/)).toBeVisible();
  await expect(board(page)).not.toContainText("0–0");
  await page.goto(`/${year}/games/3`);
  await expect(page.getByText(/No saved result/)).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(await active(page)).toEqual([]);
});

async function localReport(page) {
  const { seasonCode } = await (await page.request.get(api + "/seasons/default")).json();
  const year = seasonCode.slice(-4);
  const { games } = await (await page.request.get(api + `/seasons/${year}/games?status=played&limit=1`)).json();
  expect(games.length).toBeGreaterThan(0);
  const code = games[0].gameCode;
  const path = `/seasons/${year}/games/${code}`;
  const report = await (await page.request.get(api + path)).json();
  const preview = { ...report.game, scheduledAt: new Date(Date.parse(now) - 90 * 60_000).toISOString(),
    status: "scheduled", played: false, localScore: null, roadScore: null };
  await page.route(/^https?:\/\/(?!localhost:)/, route => route.abort());
  return { year, code, path, report, preview };
}

for (const cached of ["published report", "preview"]) {
  test(`a failed report refresh keeps new stats tabs usable after a cached ${cached}`, async ({ page }) => {
    await stubEvents(page);
    const { year, code, path, preview, report } = await localReport(page);
    const upcoming = { ...preview, scheduledAt: after(60 * 60_000) };
    report.game.scheduledAt = preview.scheduledAt;
    const url = "**/api" + path;
    await page.route(url, route => route.fulfill({ json: cached === "preview" ? { game: upcoming } : report }));
    await page.route(url + "/shots", route => route.fulfill({ json: { shots: [] } }));
    await page.route("**/api/seasons/*/games?*", route => route.fulfill({ json: {
      games: [report.game], pagination: { offset: 0, limit: 100, total: 1, hasMore: false },
    } }));
    // Recent results must not publish the fixture before the schedule does.
    await page.route("**/api/seasons/*/games?*status=played*", route => route.fulfill({ json: {
      games: [], pagination: { offset: 0, limit: 100, total: 0, hasMore: false },
    } }));
    await page.goto(`/${year}/games/${code}`);
    const overview = page.getByRole("heading", { name: "Score by period" });
    await expect(cached === "preview" ? page.getByRole("link", { name: /^Compare .+ and / }) : overview).toBeVisible();

    // The schedule knows the final even when the game query still holds a preview.
    await page.getByRole("link", { name: "Live", exact: true }).click();
    await expect(card(page, code)).toContainText(`${report.game.localScore}–${report.game.roadScore}`);
    await page.clock.setFixedTime(new Date(after(6 * 60_000)));
    await page.route(url, route => route.fulfill({ status: 503 }), { times: 1 });
    const failure = page.waitForResponse(response => response.url().endsWith(path) && response.status() === 503);
    await card(page, code).click();
    await failure;
    await expect(overview).toBeVisible();
    await page.getByRole("tab", { name: "Shooting", exact: true }).click();
    await expect(page.getByText("Shot data isn't available for this game yet.")).toBeVisible();
    const alert = page.getByRole("alert").filter({ hasText: "Could not refresh the game report." });
    await expect(alert).toBeVisible();
    await alert.getByRole("button", { name: "Retry" }).click();
    await expect(alert).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Shooting", exact: true })).toHaveAttribute("aria-selected", "true");
    expect(await page.evaluate(() => window.feeds.length)).toBe(0);
  });
}

test("native game holds a corrected final through refresh failure and hands its tab to the published report", async ({ page }) => {
  await stubEvents(page);
  const { year, code, path, preview, report } = await localReport(page);
  let stage = "preview";
  await page.route("**/api" + path, route => stage === "failed"
    ? route.fulfill({ status: 503 })
    : route.fulfill({ json: stage === "published" ? report : { game: preview } }));
  await page.goto(`/${year}/games/${code}?tab=box-score`);
  await expect.poll(() => active(page)).toHaveLength(1);
  await expect(page).toHaveURL(/-\d+\?tab=box-score$/);
  const address = page.url();
  await send(page, year, view(code, { phase: "final", score: [85, 82] }));
  await expect(board(page)).toContainText("85–82");
  await send(page, year, view(code, { phase: "final", score: [83, 82], revision: 2, done: true }), 1);
  await expect(board(page)).toContainText("83–82");
  await expect.poll(() => active(page)).toHaveLength(0);
  const check = page.getByRole("button", { name: "Check for published report" });
  stage = "failed";
  await check.click();
  await expect(page.getByText("Could not refresh the game report.")).toBeVisible();
  await expect(board(page)).toContainText("83–82");
  stage = "published";
  await check.click();
  await expect(page.getByRole("tablist", { name: "Game detail" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Box score", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(board(page)).toHaveCount(0);
  await expect(page).toHaveURL(address);
  expect(await page.evaluate(() => window.feeds.length)).toBe(1);
});

test("native cached preview rechecks publication on re-entry before subscribing", async ({ page }) => {
  await stubEvents(page);
  const { year, path, preview, report } = await localReport(page);
  const upcoming = { ...preview, scheduledAt: new Date(Date.parse(now) + 60 * 60_000).toISOString() };
  // Only move this fixture's game day. Keep the locally published result and both teams.
  report.game.scheduledAt = preview.scheduledAt;
  await page.route("**/api" + path, route => route.fulfill({ json: { game: upcoming } }));
  const start = 60 * 60_000;
  const requests = await serveScores(page, year, [view(preview.gameCode, { validAt: after(start) })]);
  await page.route("**/api/seasons/*/games?*", route => route.fulfill({ json: {
    games: [upcoming], pagination: { offset: 0, limit: 100, total: 1, hasMore: false },
  } }));
  await page.goto(`/${year}/live`);
  await card(page, preview.gameCode).click();
  await expect(page.getByRole("link", { name: /^Compare .+ and / })).toBeVisible();
  await page.getByRole("link", { name: "Back to Live" }).first().click();
  const checks = [];
  await page.route("**/api" + path, route => { checks.push(route); });
  await expireAt(page, start);
  await expect(card(page, preview.gameCode)).toContainText("85–82");
  await card(page, preview.gameCode).click();
  await expect.poll(() => checks.length).toBe(1);
  await expect(board(page)).toContainText("85–82");
  await expect(board(page)).toContainText("Q4 · 02:18");
  await checks[0].fulfill({ status: 503 });
  await expect(page.getByRole("alert")).toContainText("Could not load this game.");
  await expireAt(page, start + 46_000);
  await expect(board(page)).toContainText("Last score");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.poll(() => checks.length).toBe(2);
  await expect(board(page)).toContainText("85–82");
  expect(requests).toEqual([[preview.gameCode]]);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
  await checks[1].fulfill({ json: report });
  await expect(page.getByRole("tablist", { name: "Game detail" })).toBeVisible();
  await expect(board(page)).toHaveCount(0);
  await page.getByRole("link", { name: "Back to Live" }).first().click();
  await expect(card(page, preview.gameCode)).toContainText(`${report.game.localScore}–${report.game.roadScore}`);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

test("returning to Live without a reload replaces Q3 with the saved final and opens its stats", async ({ page }) => {
  await stubEvents(page);
  const { year, url } = await setup(page, [fixture(1, -60)]);
  const replies = [view(1, { period: "Q3", clock: "07:30", score: [48, 43] })];
  const calls = await serveScores(page, year, replies);
  await page.goto(url);
  await expect(card(page, 1)).toContainText("48–43");
  await page.getByRole("link", { name: "Replay lab" }).click();
  await expect(page.getByRole("link", { name: "Exit replay" })).toBeVisible();

  const finalAt = Date.parse(now) + 3600_000;
  replies[0] = view(1, { phase: "final", validAt: null, finalAt, done: true, score: [80, 75] });
  await page.clock.setFixedTime(new Date(finalAt + 24 * 3600_000));
  await page.getByRole("link", { name: "Exit replay" }).click();
  await expect(card(page, 1)).toContainText("80–75");
  await expect(card(page, 1)).toContainText("Final");
  expect(calls).toEqual([[1], [1]]);
  await page.route(`**/api/live/games/${year}/1`, route => route.fulfill({
    json: { ...replies[0], key: `E${year}:1`, data: analysisData(), sources: {} },
  }));
  await card(page, 1).click();
  await expect(board(page)).toContainText("80–75");
  await page.getByRole("tab", { name: "Box score", exact: true }).click();
  await expect(page.getByTestId("box-table").first()).toBeVisible();
  expect(await active(page)).toEqual([]);
});

test("an open detail accepts a saved final confirmed after its last live score", async ({ page }) => {
  await stubEvents(page);
  const { year } = await setup(page, [fixture(1, -369)]);
  await page.route(`**/api/live/games/${year}/1`, route => route.fulfill({
    json: { ...view(1, { phase: "final", score: [80, 75], validAt: null, finalAt: Date.parse(now) - 60_000 }),
      key: `E${year}:1`, done: true, data: {}, sources: {} },
  }));
  await page.goto(`/${year}/games/1`);
  await expect.poll(() => active(page)).toHaveLength(1);
  await send(page, year, view(1, { score: [48, 43], period: "Q3", clock: "07:30",
    validAt: new Date(Date.parse(now) - 3600_000).toISOString() }));
  await expect(board(page)).toContainText("48–43");
  await page.clock.setFixedTime(new Date(Date.parse(now) + 2 * 60_000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(board(page)).toContainText("80–75");
  await expect(page.getByText(/Final score .*Awaiting the published report/)).toBeVisible();
  expect(await active(page)).toEqual([]);
});

for (const saved of ["available", "offline", "older final"]) {
  test(`withdrawn final stays withdrawn at expiry with archive ${saved}`, async ({ page }) => {
    await stubEvents(page);
    const { year } = await setup(page, [fixture(1, -369)]);
    const validAt = new Date(Date.parse(now) + 15_000).toISOString();
    const resumed = view(1, { revision: 2, score: [85, 85], validAt, period: "OT1" });
    if (saved !== "offline") await page.route(`**/api/live/games/${year}/1`, route => route.fulfill({
      json: { ...(saved === "older final" ? view(1, { phase: "final", validAt: null, finalAt: Date.parse(now) }) : resumed),
        key: `E${year}:1`, done: true, data: {}, sources: {} },
    }));
    await page.goto(`/${year}/games/1`);
    await expect.poll(() => active(page)).toHaveLength(1);
    await send(page, year, view(1, { phase: "final" }));
    const score = board(page).locator('[aria-live="polite"][aria-atomic="true"]');
    await expect(score).toHaveText("85–82");
    await send(page, year, resumed, 1);
    await expect(score).toHaveText("85–85");
    await send(page, year, { ...resumed, revision: 3, clock: "01:01" }, 2);
    await expect(board(page)).toContainText("01:01");
    await expect(score).toHaveText("85–85");
    await page.clock.setFixedTime(new Date(Date.parse(now) + 2 * 60_000));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByText(saved !== "offline" ? /Last recorded score/ : /Could not load the saved game/)).toBeVisible();
    await expect(score).toHaveText("85–85");
    await expect(board(page).getByText("Final", { exact: true })).toHaveCount(0);
    await expect.poll(() => active(page)).toEqual([]);
  });
}

test("native final stays visible when the open game ages out and storage is unavailable", async ({ page }) => {
  await stubEvents(page);
  const { year } = await setup(page, [fixture(1, -369)]);
  await page.goto(`/${year}/games/1?tab=box-score`);
  await expect.poll(() => active(page)).toHaveLength(1);
  await send(page, year, view(1, { done: true, phase: "final", data: analysisData() }));
  await expect(board(page)).toContainText("85–82");
  await page.clock.setFixedTime(new Date(Date.parse(now) + 2 * 60_000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByText("Could not load the saved game.")).toBeVisible();
  await expect(board(page)).toContainText("85–82");
  await expect(page.getByTestId("box-table").first()).toBeVisible();
  expect(await active(page)).toEqual([]);
});

test("recent games keep the saved final on entry even if the full archive fails", async ({ page }) => {
  await stubEvents(page);
  const { year, url, requests } = await setup(page, [
    fixture(1, -1809), fixture(2, -1500, { played: true, localScore: 77, roadScore: 70 }),
    fixture(3, -1810), fixture(4, 1440),
  ]);
  const calls = await serveScores(page, year, [view(1, { phase: "final", done: true, validAt: null })]);
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Recent games" })).toBeVisible();
  await expect(card(page, 1)).toContainText("85–82");
  await expect(card(page, 2)).toContainText("77–70");
  await expect(card(page, 3)).toHaveCount(0);
  await expect(card(page, 4)).toHaveCount(1);
  expect(calls).toEqual([[1]]);
  await card(page, 1).click();
  await expect(page.getByText("Could not load the saved game.")).toBeVisible();
  await expect(board(page)).toContainText("85–82");
  expect(requests).toEqual([api + `/live/games/${year}/1`]);
  expect(await active(page)).toEqual([]);
});

// The first confirmation starts the ten-minute correction window. A later correction
// must beat a repeated final in memory without moving that original deadline.
for (const surface of ["returning card", "open detail"]) {
  test(`the ${surface} accepts a corrected saved final after a repeat`, async ({ page }) => {
    await stubEvents(page);
    const { year, url } = await setup(page, [fixture(1, -363)]);
    const finalAt = Date.parse(now) - 4 * 60_000;
    const repeated = view(1, { phase: "final", finalAt, score: [81, 78],
      validAt: new Date(finalAt + 120_000).toISOString() });
    const corrected = { ...repeated, score: [80, 78], validAt: new Date(finalAt + 240_000).toISOString(), done: true };
    const replies = [repeated];
    const calls = await serveScores(page, year, replies);
    const returning = surface === "returning card";
    const scoreboard = returning ? card(page, 1) : board(page);
    if (returning) {
      await page.goto(url);
    } else {
      await page.route(`**/api/live/games/${year}/1`, route => route.fulfill({
        json: { ...corrected, key: `E${year}:1`, data: {}, sources: {} },
      }));
      await page.goto(`/${year}/games/1`);
      await expect.poll(() => active(page)).toHaveLength(1);
      await send(page, year, repeated);
    }
    await expect(scoreboard).toContainText("81–78");
    if (returning) {
      await page.getByRole("link", { name: "Replay lab" }).click();
      await expect(page.getByRole("link", { name: "Exit replay" })).toBeVisible();
      replies[0] = corrected;
    }
    await page.clock.setFixedTime(new Date(Date.parse(now) + (returning ? 12 * 60 : 8) * 60_000));
    if (returning) await page.getByRole("link", { name: "Exit replay" }).click();
    else await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(scoreboard).toContainText("80–78");
    await expect(scoreboard).toContainText("Final");
    await expect.poll(() => active(page)).toEqual([]);
    expect(calls).toEqual(returning ? [[1], [1]] : []);
  });
}
