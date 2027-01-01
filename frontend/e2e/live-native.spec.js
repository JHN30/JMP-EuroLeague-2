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

async function openTab(page, name) {
  const trigger = page.getByRole("button", { name: "Game views" });
  if (await trigger.isVisible()) await trigger.click();
  await page.getByRole("tab", { name, exact: true }).click();
}

test("an interrupted detail keeps its score, stats and controls until it recovers", async ({ page }) => {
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
  await kept();
  // Header recovers first. The late box score is noted beside its own figures only.
  const next = { score: [17, 13], period: "Q1", clock: "03:42", validAt: at(47_000) };
  await send(page, year, view(1, { ...next, revision: 2, sources: { header: sources(47_000).header } }), 1);
  await expect(score).toHaveText("17–13");
  await expect(board(page)).toContainText("Q1 · 03:42");
  await expect(mini).toContainText("Q1 · 03:42");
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

test("a halted game keeps its last score and clock without a live count or open stream", async ({ page }) => {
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
