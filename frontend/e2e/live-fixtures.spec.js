import { test, expect } from "@playwright/test";
import { serveHome, setSchedule } from "./support/home";

const api = "http://localhost:3000/api";
const now = Date.parse("2026-12-03T19:00:00+01:00");
// Game codes that no real response uses. Any official result the site loads would end these fixtures' live score.
const base = 9000;
const card = (page, code) => page.locator(`[data-fixture-code="${base + code}"]`);
// The Header time that the mocked server reports. It moves with the browser's clock.
let observed;
const count = page => page.locator("[data-live-count]:visible");

// Leave and return to the tab, which starts a fresh request without waiting for the next poll.
async function revisit(page, ms = 0) {
  observed += ms;
  await page.clock.setFixedTime(new Date(await page.evaluate(() => Date.now()) + ms));
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

// Hide a card and wait until the page has noticed, so that a tab return right after it cannot still request its score.
// An empty `display` shows it again.
async function hide(link, display = "none") {
  await link.evaluate((el, value) => new Promise(done => {
    el.style.display = value;
    // Observers report in the order they were created, so the page's own has already run.
    new IntersectionObserver((_, own) => {
      own.disconnect();
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)));
    }).observe(el);
  }), display);
}

test.use({ timezoneId: "Europe/Belgrade" });
test.beforeEach(async ({ page, request }) => {
  expect((await (await request.get(api + "/health")).json()).target).toBe("local");
  observed = now;
  await page.clock.setFixedTime(new Date(now));
  await page.addInitScript(at => {
    localStorage.setItem("analytics-consent", JSON.stringify({ choice: "rejected", at }));
    window.feeds = [];
    window.EventSource = class extends EventTarget {
      constructor(url) {
        super();
        this.url = url;
        window.feeds.push(this);
      }
      close() { this.closed = true; }
    };
  }, new Date(now).toISOString());
});

async function fixtures(page, count = 6) {
  const { seasonCode } = await (await page.request.get(api + "/seasons/default")).json();
  const year = seasonCode.slice(-4);
  const { games } = await (await page.request.get(api + `/seasons/${year}/games?status=scheduled&order=asc&limit=10`)).json();
  const rows = Array.from({ length: count }, (_, i) => ({
    ...games[i % games.length], gameCode: base + i + 1, phaseCode: "RS", roundNumber: 13, roundName: "Round 13",
    played: false, status: "scheduled", scheduledAt: new Date(now - 60 * 60_000 + i * 1000).toISOString(),
  }));
  const calls = [];
  const scores = rows.map(row => ({
    key: `E${year}:${row.gameCode}`, phase: "in-progress", score: [85, 82], period: "OT1", clock: "02:18",
    opensAt: now - 3600_000, scheduled: false, done: false, delayed: false,
    revision: 1,
  }));
  await page.route("**/api/live**", route => {
    const url = new URL(route.request().url());
    const keys = url.searchParams.get("games")?.split(",").map(Number);
    calls.push(keys?.map(code => code - base) ?? url.pathname);
    if (!keys) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { games: keys.map(code =>
      ({ ...scores[rows.findIndex(row => row.gameCode === code)], validAt: new Date(observed).toISOString() })) } });
  });
  await page.route(`**/api/seasons/${year}/games?*`, route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("status") !== "scheduled" && !params.has("round")) return route.fallback();
    const selected = params.has("round") ? rows.filter(r => r.roundNumber === Number(params.get("round"))) : rows;
    return route.fulfill({ json: { games: selected, pagination: { total: selected.length, hasMore: false } } });
  });
  await serveHome(page, home => setSchedule(home, rows, rows.filter(row => row.roundNumber === rows[0].roundNumber)));
  return { year, rows, calls, scores };
}

test("Home only requests visible cards and renders score corrections and delays", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 940 });
  const { year, calls, scores, rows } = await fixtures(page);
  const pending = [];
  await page.route("**/api/live/games?*", route => pending.push(route), { times: 1 });
  await page.goto(`/${year}/home`);
  const list = page.locator("#upcoming-games-list");
  await list.scrollIntoViewIfNeeded();
  await expect.poll(() => pending.length).toBe(1);
  await expect(card(page, 1).locator("time.face-off-center")).toHaveAttribute("datetime", rows[0].scheduledAt);
  await expect(card(page, 1)).not.toContainText("Awaiting update");
  await pending[0].fallback();
  await expect(card(page, 1)).toContainText("Live · OT1 · 02:18");
  await expect(card(page, 1).locator(".score")).toHaveText(["85", "82"]);
  await expect(card(page, 6)).toBeHidden();
  expect(calls.flat()).not.toContain(6);
  scores[0].score = [83, 82];
  await page.locator('[aria-controls="upcoming-games-list"]').click();
  await card(page, 6).scrollIntoViewIfNeeded();
  await expect(card(page, 6)).toContainText("02:18");
  await card(page, 1).scrollIntoViewIfNeeded();
  await expect(card(page, 1).locator(".score")).toHaveText(["83", "82"]);
  scores[0].delayed = true;
  await page.locator('[aria-controls="upcoming-games-list"]').click();
  await card(page, 1).scrollIntoViewIfNeeded();
  await expect(card(page, 1)).toContainText("Last · OT1 · 02:18");
  await expect(card(page, 1).locator(".score")).toHaveText(["83", "82"]);
  expect(calls.every(Array.isArray)).toBe(true);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

test("two cards keep their scores through pending and failed polls, expire quietly and recover", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 1100 });
  const { year, scores, calls } = await fixtures(page, 2);
  Object.assign(scores[0], { score: [10, 6], period: "Q1", clock: "05:10" });
  Object.assign(scores[1], { score: [0, 0], period: "Q1", clock: "09:50" });
  await page.goto(`/${year}/games?phase=RS&round=13`);
  const score = code => card(page, code).locator(".score-pill");
  const current = async (home, zero) => {
    await expect(card(page, 1)).toContainText(home);
    await expect(card(page, 2)).toContainText(zero);
    await expect(score(1)).toHaveAttribute("aria-label", "Score 10 to 6");
    await expect(score(2)).toHaveAttribute("aria-label", "Score 0 to 0");
  };
  await current("Live · Q1 · 05:10", "Live · Q1 · 09:50");
  await expect(count(page)).toHaveText("2");
  const held = [];
  const interrupt = route => { held.push(route); };
  await page.route("**/api/live/games?*", interrupt);
  await revisit(page, 15_000);
  await expect.poll(() => held.length).toBe(1);
  await current("Live · Q1 · 05:10", "Live · Q1 · 09:50");
  const failed = page.waitForResponse(r => r.url().includes("/live/games?") && r.status() === 503);
  await held[0].fulfill({ status: 503 });
  await failed;
  await current("Live · Q1 · 05:10", "Live · Q1 · 09:50");
  await revisit(page, 31_000);
  await current("Last · Q1 · 05:10", "Last · Q1 · 09:50");
  await expect(count(page)).toHaveCount(0);
  await page.unroute("**/api/live/games?*", interrupt);
  Object.assign(scores[0], { score: [17, 13], clock: "03:42" });
  await revisit(page, 1000);
  await expect(card(page, 1)).toContainText("Live · Q1 · 03:42");
  await expect(score(1)).toHaveAttribute("aria-label", "Score 17 to 13");
  await expect(score(2)).toHaveAttribute("aria-label", "Score 0 to 0");
  await expect(count(page)).toHaveText("2");
  expect(calls.every(Array.isArray)).toBe(true);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

test("Games ranks six live games at period changes, not score changes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 844 });
  const { year, scores, calls } = await fixtures(page, 6);
  const setup = [["Q1", 1], ["Q3", 0], ["Q4", 6], ["Q4", 5], ["OT1", 8], ["Q2", 2]];
  setup.forEach(([period, margin], i) => Object.assign(scores[i], { period, score: [80 + margin, 80] }));
  await page.goto(`/${year}/games?phase=RS&round=13`);
  const ids = selector => page.locator(selector).evaluateAll(nodes => nodes.map(node => Number(node.dataset.fixtureCode) - 9000));
  const order = () => ids(".featured-games .fixture-card");
  await expect.poll(order).toEqual([5, 4, 3, 2, 6, 1]);
  await expect.poll(() => ids(".fixture-card.featured")).toEqual([5, 4]);
  await expect(card(page, 2).locator(".leading, .win")).toHaveCount(0);
  scores[2].score = [81, 80];
  await revisit(page, 15000);
  await expect(card(page, 3).locator(".score-pill")).toHaveAttribute("aria-label", "Score 81 to 80");
  expect(await order()).toEqual([5, 4, 3, 2, 6, 1]);
  scores[1].period = "Q4";
  await revisit(page, 15000);
  await expect.poll(order).toEqual([5, 2, 3, 4, 6, 1]);
  scores[4].delayed = true;
  Object.assign(scores[1], { phase: "final", done: true, score: [82, 80] });
  await revisit(page, 15000);
  await expect.poll(order).toEqual([3, 4, 6, 1]);
  await expect(card(page, 5)).toContainText("Last · OT1");
  await expect(card(page, 2).locator(".score-pill .win")).toHaveText("82");
  await expect.poll(() => ids(".fixture-card.featured")).toEqual([3, 4]);
  expect(calls.every(Array.isArray)).toBe(true);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
  await page.locator('[data-score-jump="9001"]').click();
  await expect(card(page, 1)).toBeFocused();
  await expect(card(page, 1)).toBeInViewport();
  await page.getByRole("button", { name: "Final 1", exact: true }).click();
  await expect(page).toHaveURL(/show=final/);
  await expect(page.locator(".fixture-card")).toHaveCount(1);
  await expect(card(page, 2)).toBeVisible();
  await page.getByRole("button", { name: "All 6", exact: true }).click();
  await expect.poll(order).toEqual([3, 4, 6, 1]);
});

test("Games selects only visible eligible fixtures in the chosen round", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 1100 });
  const { year, rows, calls, scores } = await fixtures(page);
  rows[1].status = "postponed";
  rows[2].status = "cancelled";
  rows[3].scheduledAt = null;
  Object.assign(rows[4], { played: true, status: "completed", localScore: 100, roadScore: 95, overtimes: 1 });
  rows[5].roundNumber = 14;
  scores[0].score = [0, 0];
  await page.goto(`/${year}/games?phase=RS&round=13`);
  await expect(card(page, 1)).toContainText("Live · OT1 · 02:18");
  await expect(card(page, 1)).toHaveCSS("opacity", "1");
  await expect(card(page, 1).locator(".score-pill")).toHaveAttribute("aria-label", "Score 0 to 0");
  await expect(card(page, 1).locator(".win")).toHaveCount(0);
  await expect(card(page, 2)).toContainText("Postponed");
  await expect(card(page, 3)).toContainText("Cancelled");
  await expect(card(page, 5)).toContainText("Final · OT");
  expect(calls).toEqual([[1]]);
  await page.getByRole("combobox", { name: "Round", exact: true }).selectOption("14");
  await expect(card(page, 6)).toContainText("Live · OT1");
  expect(calls.at(-1)).toEqual([6]);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
  Object.assign(rows[0], { played: true, status: "completed", localScore: 88, roadScore: 84 });
  await page.goto(`/${year}/games?phase=RS&round=13`);
  await expect(card(page, 1).locator(".score-pill")).toHaveAttribute("aria-label", "Final score 88 to 84");
  await expect(card(page, 1)).not.toContainText("Preview");
  expect(calls).toEqual([[1], [6]]);
});

async function uncounted(page) {
  const { width, height } = page.viewportSize();
  const live = page.getByRole("link", { name: "Live", exact: true });
  await expect(live).toBeVisible();
  await page.setViewportSize({ width: 390, height });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(live).toBeVisible();
  await expect(count(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width, height });
}

test("Games returns from a published detail to the cached round without requesting that score again", async ({ page }) => {
  const { year, rows, calls } = await fixtures(page, 1);
  const path = `/${year}/games?phase=RS&round=13`;
  const game = { ...rows[0], played: true, status: "completed", localScore: 84, roadScore: 82 };
  const reports = [];
  await page.route(`**/api/seasons/${year}/games/${game.gameCode}`, route => { reports.push(route); });
  await page.goto(path);
  await expect(card(page, 1)).toContainText("Live · OT1");
  await expect(count(page)).toHaveText("1");
  await card(page, 1).click();
  await expect.poll(() => reports.length).toBe(1);
  const board = page.getByRole("region", { name: "Game scoreboard" });
  await expect(board).toContainText("85–82");
  await expect(board).toContainText("OT1 · 02:18");
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
  await reports[0].fulfill({ json: { game } });
  await expect(page.getByRole("tablist", { name: "Game detail" })).toBeVisible();
  await expect(board).toHaveCount(0);
  // The official result ends the count at once, in both menus and back on the list.
  await uncounted(page);
  await page.getByRole("link", { name: "Back to Games", exact: true }).first().click();
  await expect(card(page, 1).locator(".score-pill")).toHaveAttribute("aria-label", "Final score 84 to 82");
  await expect(card(page, 1)).toBeFocused();
  await uncounted(page);
  expect(calls).toEqual([[1]]);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

test("unrelated and historical routes never start collection", async ({ page }) => {
  const { year, calls } = await fixtures(page);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto(`/${year}/standings`);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("link", { name: "Live", exact: true })).toBeVisible();
  await page.goto(`/${year - 1}/games`);
  await expect(page.locator(".fixture-card").first()).toBeVisible();
  await expect(page.locator('.fixture-card[href*="native=1"]')).toHaveCount(0);
  expect(calls).toEqual([]);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

const placement = (page, name) => page.locator(`[data-fixture-place="${name}"]`);

async function openAndReturn(page, link, label) {
  const origin = page.url();
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/games/[^/]*${base + 1}$`));
  await expect.poll(() => page.evaluate(() => window.feeds.filter(f => !f.closed).length)).toBe(1);
  await page.getByRole("link", { name: "Back to " + label, exact: true }).first().click();
  await expect(page).toHaveURL(origin);
  await expect(link).toBeFocused();
  expect(await page.evaluate(() => window.feeds.filter(f => !f.closed).length)).toBe(0);
}

async function serveGame(page, year, game) {
  await page.route(`**/api/seasons/${year}/games/${game.gameCode}`, route => route.fulfill({ json: { game } }));
}

test("Team Games features the live game beside its row, and a published result moves it to Results once", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 2400 });
  const { year, rows, calls, scores } = await fixtures(page, 2);
  const [game, later] = rows;
  const club = game.roadTeam.clubCode;
  Object.assign(later, { localTeam: game.roadTeam, roadTeam: game.localTeam, roundNumber: 14, roundName: "Round 14",
    scheduledAt: new Date(now + 5 * 24 * 3600_000).toISOString() });
  const won = { ...game, gameCode: base + 50, roundNumber: 12, roundName: "Round 12", played: true, status: "completed",
    localScore: 70, roadScore: 80, scheduledAt: new Date(now - 7 * 24 * 3600_000).toISOString() };
  await page.route(`**/api/seasons/${year}/teams/${club}/games*`, route =>
    route.fulfill({ json: { games: [won, ...rows], pagination: { hasMore: false } } }));
  await page.goto(`/${year}/teams/${club}?tab=games`);
  const featured = page.locator(".featured-game");
  const row = placement(page, "team-games").first();
  const margin = page.locator("section", { has: page.getByRole("heading", { name: "Scoring margin" }) });
  const results = page.locator("section", { has: page.getByRole("heading", { name: /^Results/ }) });
  await expect(featured.getByRole("heading", { name: "Live" })).toBeVisible();
  await expect(featured).toContainText("82-85");
  await expect(featured).toContainText("OT1 · 02:18");
  await expect(row).toContainText("82 - 85");
  // Shown twice, asked for once.
  expect(calls).toEqual([[1]]);

  // One hidden placement leaves the other subscribed. A correction reaches both and leaves the form alone.
  await hide(row);
  Object.assign(scores[0], { score: [84, 87], revision: 2 });
  await revisit(page, 46_000);
  await expect(featured).toContainText("87-84");
  await expect(margin.locator("dd").first()).toHaveText("1-0");
  await expect(results.locator("ul > li")).toHaveCount(1);
  const asked = calls.length;
  await hide(featured);
  await revisit(page, 46_000);
  expect(calls).toHaveLength(asked);
  await hide(featured, "");
  await hide(row, "");
  await expect(row).toContainText("87 - 84");

  // The game page reads the official result first. Back on the tab the cached schedule must not show it twice.
  await serveGame(page, year, { ...game, played: true, status: "completed", localScore: 95, roadScore: 90 });
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/games\//);
  await expect(page.getByRole("tablist", { name: "Game detail" })).toBeVisible();
  await page.goBack();
  await expect(results.locator("ul > li")).toHaveCount(2);
  const moved = results.locator(`[data-fixture-code="${game.gameCode}"]`);
  await expect(moved).toContainText("90-95");
  await expect(moved).toBeFocused();
  await expect(page.locator("section", { has: page.getByRole("heading", { name: /^Upcoming/ }) }).locator("ul > li")).toHaveCount(1);
  await expect(margin.locator("dd")).toHaveText(["1-1", "+2.5", "L1"]);
});

test("Compare keeps its picker and game link separate, validates the requested pair and retains home order", async ({ page }) => {
  const { year, rows, calls } = await fixtures(page, 2);
  const [game, other] = rows;
  other.status = "postponed";
  await serveGame(page, year, game);
  const home = game.localTeam.clubCode;
  const away = game.roadTeam.clubCode;
  const comparison = (a, b) => `/${year}/compare?view=teams&teamA=${a}&teamB=${b}&game=${game.gameCode}`;
  await page.goto(`/${year}/compare`);
  const action = placement(page, "compare-round");
  await action.scrollIntoViewIfNeeded();
  await expect(action).toContainText("85 - 82");
  await expect(action).toHaveAttribute("href", /-9001$/);
  await expect(page.locator("button a, a button")).toHaveCount(0);
  await openAndReturn(page, action, "Compare");
  await page.getByRole("button", { name: /^Compare .+ and / }).first().click();
  await expect.poll(() => new URL(page.url()).searchParams.get("teamA")).toBe(home);
  const selected = placement(page, "compare-game");
  await expect(selected).toContainText("85 - 82");
  await expect(page.getByRole("link", { name: "All-time head-to-head" })).toBeVisible();
  await openAndReturn(page, selected, "Compare");
  await page.goto(comparison(away, home));
  await expect(selected).toContainText("85 - 82");
  await expect(selected.locator(".score-clubs > b")).toHaveText([
    game.localTeam.tvCode ?? game.localTeam.abbreviatedName ?? home,
    game.roadTeam.tvCode ?? game.roadTeam.abbreviatedName ?? away,
  ]);
  const requested = calls.length;
  await page.goto(comparison(home, other.roadTeam.clubCode));
  await expect(page.getByRole("link", { name: "All-time head-to-head" })).toBeVisible();
  await expect(selected).toHaveCount(0);
  await page.goto(comparison(home, away).split("&game=")[0]);
  await expect(page.getByRole("link", { name: "All-time head-to-head" })).toBeVisible();
  await expect(selected).toHaveCount(0);
  expect(calls).toHaveLength(requested);
});

test("Season Overview starts at the opening boundary and keeps the recap independent of live changes", async ({ page }) => {
  const { year, rows, calls, scores } = await fixtures(page, 1);
  const game = rows[0];
  game.scheduledAt = new Date(now + 360_000).toISOString();
  await serveGame(page, year, game);
  await page.goto(`/${year}/overview`);
  const link = placement(page, "season-overview");
  const recap = page.getByText("Defining games", { exact: true }).first();
  await expect(recap).toBeVisible({ timeout: 20000 });
  await expect(link).toHaveCount(0);
  expect(calls).toEqual([]);
  const before = await page.locator("main h1").innerText();
  await page.clock.setFixedTime(new Date(now + 60_000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(link).toContainText("85 - 82");
  expect(calls).toEqual([[1]]);
  scores[0].score = [80, 82];
  await hide(link);
  await revisit(page, 46_000);
  await expect(count(page)).toHaveCount(0);
  await link.evaluate(el => { el.style.display = ""; });
  await expect(link).toContainText("80 - 82");
  await expect(link.locator(".leading-score")).toHaveText("82");
  await expect(page.locator("main h1")).toHaveText(before);
  await expect(recap).toBeVisible();
  await openAndReturn(page, link, "Overview");
});

async function seededClubs(page, year) {
  const { standings } = await (await page.request.get(api + `/seasons/${year}/phases/RS/standings`)).json();
  const { teams } = await (await page.request.get(api + `/seasons/${year}/teams`)).json();
  return position => teams.find(team => team.clubCode === standings.find(row => row.basic.position === position).clubCode);
}

test("Postseason selected series checks the actual home side and keeps live leads out of series wins", async ({ page }) => {
  const { year, rows, calls, scores } = await fixtures(page, 2);
  const seed = await seededClubs(page, year);
  const [game, other] = rows;
  Object.assign(game, { phaseCode: "PO", localTeam: seed(6), roadTeam: seed(3) });
  Object.assign(other, { phaseCode: "PO", localTeam: seed(5), roadTeam: seed(4) });
  const series = rows.map(row => ({
    phaseCode: "PO", clubA: row.roadTeam, clubB: row.localTeam, gamesPlayed: 1,
    clubAWins: 1, clubBWins: 0, winnerClubCode: null,
    games: [
      { gameCode: 100 + row.gameCode, roundNumber: 1, scheduledAt: new Date(now - 86400000).toISOString(),
        localClubCode: row.roadTeam.clubCode, roadClubCode: row.localTeam.clubCode, localScore: 88, roadScore: 80 },
      { gameCode: row.gameCode, roundNumber: 2, scheduledAt: row.scheduledAt,
        localClubCode: row.localTeam.clubCode, roadClubCode: row.roadTeam.clubCode, localScore: null, roadScore: null },
    ],
  }));
  await page.route(`**/api/seasons/${year}/postseason-series`, route => route.fulfill({ json: { series } }));
  await serveGame(page, year, game);
  await page.goto(`/${year}/postseason`);
  const lead = placement(page, "postseason");
  await expect(lead).toHaveAttribute("data-fixture-code", "9001");
  await expect(lead).toContainText("85 - 82");
  await expect(lead).toContainText(game.localTeam.abbreviatedName);
  await expect(lead).toContainText(game.roadTeam.abbreviatedName);
  await expect(page.locator(".result")).toContainText("lead 1–0");
  const group = page.getByRole("group", { name: "3 v 6", exact: true });
  const before = await group.innerText();
  await group.getByRole("button").first().click();
  const action = placement(page, "matchup");
  await action.scrollIntoViewIfNeeded();
  await expect(action).toHaveAttribute("data-fixture-code", "9001");
  await expect(action).toContainText("85 - 82");
  await expect(page.locator('a[href$="/games/9101"]')).toContainText("88-80");
  expect(calls.at(-1)).toEqual([1]);
  await openAndReturn(page, action, "Postseason");
  await expect(action).toHaveAttribute("data-fixture-code", "9001");
  scores[0].score = [80, 82];
  await page.keyboard.press("Escape");
  await page.getByRole("group", { name: "4 v 5", exact: true }).getByRole("button").first().click();
  await expect(action).toHaveAttribute("data-fixture-code", "9002");
  await expect(page.getByRole("dialog", { name: /4 v 5/ })).toBeVisible();
  await action.scrollIntoViewIfNeeded();
  await expect(action).toContainText("85 - 82");
  expect(calls.at(-1)).toEqual([2]);
  await page.getByRole("button", { name: "Close matchup" }).click();
  await group.getByRole("button").first().click();
  await action.scrollIntoViewIfNeeded();
  await expect(action).toContainText("80 - 82");
  await page.keyboard.press("Escape");
  expect(await group.innerText()).toBe(before);
  expect(calls.at(-1)).toEqual([1]);
});
