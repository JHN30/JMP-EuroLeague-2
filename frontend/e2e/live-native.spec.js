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
  const { url, requests } = await setup(page, [fixture(4, null), fixture(3, 1440), fixture(1, 1440), fixture(6, 2100, { roundNumber: 14 })]);
  await page.goto(url);
  await expect(page.getByText("No games today.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Upcoming round" })).toBeVisible();
  expect(requests).toEqual([]);
});

test("empty and failed schedules have distinct states and retry", async ({ page }) => {
  const { url, requests } = await setup(page);
  await page.route("**/api/seasons/*/games?*", route => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto(url);
  await expect(page.getByText("Could not load the schedule.")).toBeVisible();
  await page.getByRole("button", { name: /retry|try again/i }).click();
  await expect(page.getByText("No upcoming games scheduled.")).toBeVisible();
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
  await expect(card(page, 3)).toContainText("Live updates delayed");
  await expect(card(page, 5)).toContainText("90–80");
  await expect(card(page, 6)).toContainText("Postponed");
  await expect(card(page, 7)).toContainText(/20:00|8:00/);
  await expect.poll(() => page.locator("[data-live-card]").evaluateAll(links => links.map(el => Number(el.dataset.liveCard))))
    .toEqual([4, 1, 7, 2, 3, 5, 6]);
  expect(calls).toEqual([[3, 4, 7]]);
  expect(requests).toEqual([]);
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
  await expect(valid).toHaveText(good);
  await expect(header).toContainText("1 of 3");
  await expect(header.locator("dd").nth(4)).toHaveText("-");
  await expect(plays).toContainText("OK");
  await seek(9);
  await expect(header).toContainText("OK");
  await expect(valid).not.toHaveText(good);
  await toggle.click();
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
  await expect(page).toHaveURL(/real-madrid-vs-olympiacos-9$/);
  expect(await active(page)).toEqual([]);
  await page.clock.setFixedTime(new Date(Date.parse(now) + 300_000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => active(page)).toHaveLength(1);
  await send(page, year, view(9, { phase: "pregame", score: null }));
  await expect(board(page)).toContainText("Pregame");
  await page.evaluate(() => window.feeds.at(-1).dispatchEvent(new Event("error")));
  await expect(board(page)).toContainText("Live updates delayed");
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
  await page.clock.setFixedTime(new Date(Date.parse(now) + 86400_000));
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
    const { year, url, requests } = await setup(page, [fixture(1, 60)]);
    await page.goto(`/${year}/home`);
    if (width < 640) await page.getByRole("button", { name: "Menu", exact: true }).click();
    const live = page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Live", exact: true });
    await expect(live).toHaveAttribute("href", url);
    await live.click();
    await expect(page).toHaveURL(url);
    await expect(card(page, 1)).toContainText("Upcoming");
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
  await page.getByRole("tab", { name: "Dashboard" }).click();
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

test("native dashboard links, chart and shot controls work on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await openAnalysis(page);
  const dashboard = page.getByTestId("dashboard");
  await expect(dashboard.getByTestId("leaders")).toContainText("Player");
  await expect(dashboard.locator("svg.viz-svg").first()).toBeVisible();
  await dashboard.getByRole("button", { name: "Shots", exact: true }).click();
  await expect(dashboard.locator('[data-view="shots"]')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await dashboard.getByRole("button", { name: "Open Overview" }).click();
  await expect(page.getByTestId("starting-five")).toHaveCount(2);
  await expect(page).toHaveURL(/[?]tab=overview/);
  expect(await active(page)).toHaveLength(1);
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
  await expect(page.getByText(/Box score updates delayed/)).toBeVisible();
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
  await expect(panel).toContainText("Play-by-play unavailable");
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
  await page.getByRole("tab", { name: "Rotations" }).click();
  await expect(page.getByText("Waiting for scoring and substitution times.")).toBeVisible();
  await expect(page.getByTestId("stint")).toHaveCount(0);
  second.clock = "09:22";
  await send(page, year, view(1, { data, revision: 2, period: "Q2", score: data.header.score }), 1);
  await expect(page.getByTestId("stint").first()).toBeVisible();
  await page.getByRole("tab", { name: "Game flow" }).click();
  await expect(page.getByTestId("flow-strip")).toContainText("3-0");
});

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
  await page.getByTestId("pbp-filters-button").click();
  await page.getByTestId("pbp-show-select").selectOption("All");
  const row = page.getByTestId("pbp-row").first();
  await expect(row).toContainText("5–0");
  await expect(row).not.toContainText("+3");
  await expect(row).not.toContainText("5–0 run");
  await expect(page.getByText(/Some plays are missing/)).toBeVisible();
  data.playbyplay.plays = [first, two, free];
  await send(page, year, view(1, { data, revision: 2, period: "Q2", score: free.score }), 1);
  await expect(row).toContainText("+1");
  await expect(row).toContainText("5–0 run");
  await expect(page.getByText(/Some plays are missing/)).toHaveCount(0);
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
  await page.getByRole("tab", { name: "Game flow" }).click();
  await expect(page.getByText("Game flow needs the earlier plays.")).toBeVisible();
  await expect(page.getByTestId("flow-strip")).toHaveCount(0);
  await page.getByRole("tab", { name: "Rotations" }).click();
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
  await page.getByRole("tab", { name: "Game flow" }).click();
  await expect(page.getByTestId("lead-tracker")).toBeVisible();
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
  await page.getByRole("tab", { name: "Rotations" }).click();
  await expect(page.getByTestId("rotations")).toBeVisible();
  await expect(page.getByTestId("stint")).toHaveCount(0);
  const plays = flowData().playbyplay.plays;
  plays.push({ ...plays[0], period: "Q3", id: "4", order: 4, score: final.score },
    { ...plays[0], period: "Q4", id: "5", order: 5, type: "EG", clock: "00:00", score: null, team: "" });
  data.playbyplay = { plays, actualPeriod: 4, ended: true };
  await send(page, year, view(1, { ...final, data, revision: 3 }), 2);
  await expect(page.getByTestId("stint").first()).toBeVisible();
  await page.getByRole("tab", { name: "Game flow" }).click();
  await expect(page.getByTestId("lead-tracker")).toBeVisible();
  await expect(board(page)).toContainText("6–3");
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
  await page.getByRole("tab", { name: "Play-by-play" }).click();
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
  let published = false;
  await page.route("**/api" + path, route => route.fulfill({ json: published ? report : { game: upcoming } }));
  await page.route("**/api/seasons/*/games?*", route => route.fulfill({ json: {
    games: [upcoming], pagination: { offset: 0, limit: 100, total: 1, hasMore: false },
  } }));
  await page.goto(`/${year}/live`);
  await card(page, preview.gameCode).click();
  await expect(page.getByText("This game hasn't been played yet")).toBeVisible();
  await page.getByRole("link", { name: "Back to Live" }).first().click();
  published = true;
  await card(page, preview.gameCode).click();
  await expect(page.getByRole("tablist", { name: "Game detail" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Live" }).first().click();
  await expect(card(page, preview.gameCode)).toContainText(`${report.game.localScore}–${report.game.roadScore}`);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

for (const saved of [true, false]) {
  test(`withdrawn final stays withdrawn at expiry with archive ${saved ? "available" : "offline"}`, async ({ page }) => {
    await stubEvents(page);
    const { year } = await setup(page, [fixture(1, -369)]);
    const validAt = new Date(Date.parse(now) + 15_000).toISOString();
    const resumed = view(1, { revision: 2, score: [85, 85], validAt, period: "OT1" });
    if (saved) await page.route(`**/api/live/games/${year}/1`, route => route.fulfill({
      json: { ...resumed, key: `E${year}:1`, done: true, data: {}, sources: {} },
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
    await expect(page.getByText(saved ? /Last recorded score/ : /Could not load the saved game/)).toBeVisible();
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
