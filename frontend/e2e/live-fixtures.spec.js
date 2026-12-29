import { test, expect } from "@playwright/test";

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

for (const width of [390, 1440]) {
  test(`Games ranks six live games at period changes, not score changes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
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
}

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

for (const source of ["Home", "Games"]) {
  test(`${source} opens a native game and restores the originating card and filters`, async ({ page }) => {
    const home = source === "Home";
    // An unavailable crest must not shrink the rows above the restored card.
    if (home) await page.route("**/*", route => route.request().resourceType() === "image" ? route.abort() : route.fallback());
    await page.setViewportSize({ width: home ? 390 : 1024, height: 740 });
    const { year, rows } = await fixtures(page);
    const code = home ? 6 : 2;
    const path = `/${year}/${home ? "home" : "games?phase=RS&round=13"}`;
    await serveGame(page, year, rows[code - 1]);
    await page.goto(path);
    if (home) await page.locator('[aria-controls="upcoming-games-list"]').click();
    const link = card(page, code);
    await link.scrollIntoViewIfNeeded();
    await expect(link).toContainText("02:18");
    const before = await page.evaluate(() => window.scrollY);
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/games/[^/]*${base + code}$`));
    await expect.poll(() => page.evaluate(() => window.feeds.filter(f => !f.closed).length)).toBe(1);
    await page.getByRole("tab", { name: "Overview", exact: true }).click();
    const back = page.getByRole("link", { name: `Back to ${source}`, exact: true }).first();
    await expect(back).toHaveAttribute("href", path);
    await back.click();
    await expect(page).toHaveURL(path);
    await expect(link).toBeVisible();
    await expect(link).toBeFocused();
    await expect.poll(() => page.evaluate(y => Math.abs(window.scrollY - y), before)).toBeLessThan(5);
    expect(await page.evaluate(() => window.feeds.filter(f => !f.closed).length)).toBe(0);
  });
}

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

for (const width of [390, 1440]) {
  test(`Home counts five live finals before publication and corrects overtime at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1200 });
    const { year, rows, scores, calls } = await fixtures(page, 10);
    for (const game of scores.slice(0, 5)) Object.assign(game, { phase: "final", period: "Q4", clock: "00:00" });
    for (const row of rows.slice(5)) row.scheduledAt = new Date(now + 24 * 3600_000).toISOString();
    await page.goto(`/${year}/home`);
    const line = page.locator("main h1 + p");
    await card(page, 5).scrollIntoViewIfNeeded();
    await expect(line).toHaveText(/^Under way · 5 of 10 games played · next game tomorrow at /);
    await expect(line.getByRole("link")).toHaveCount(0);
    await expect(count(page)).toHaveCount(0);
    Object.assign(scores[4], { phase: "in-progress", score: [85, 85], period: "OT1", clock: "04:55" });
    await revisit(page, 15_000);
    await expect(line).toContainText("1 game confirmed live · 4 of 10 games played");
    await expect(line.getByRole("link")).toHaveText("Follow live →");
    Object.assign(scores[4], { phase: "final", score: [87, 85], done: true, clock: "00:00" });
    await revisit(page, 15_000);
    await expect(line).toContainText("5 of 10 games played · next game tomorrow");
    await expect(line.getByRole("link")).toHaveCount(0);
    expect(calls.flat().every(code => code <= 5)).toBe(true);
    expect(await page.evaluate(() => window.feeds.length)).toBe(0);
  });
}

for (const width of [390, 1024]) {
  test(`passive Live navigation and round count at ${width}px`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 1200 });
    const { year, calls, scores } = await fixtures(page, 4);
    scores[1].delayed = true;
    Object.assign(scores[2], { phase: "final", done: true });
    await page.goto(`/${year}/home`);
    await page.locator("#upcoming-games-list").scrollIntoViewIfNeeded();
    const line = page.locator("main h1 + p");
    await expect(line).toContainText("2 games confirmed live");
    await expect(line).toContainText("1 of 4 games played (confirmed only)");
    await expect(line.getByRole("link")).toHaveAttribute("href", `/${year}/live`);
    const before = calls.length;
    if (width < 640) await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(page.getByRole("link", { name: "Live 2 games in progress", exact: true })).toBeVisible();
    await expect(count(page)).toHaveText("2");
    await page.screenshot({ path: info.outputPath(`live-count-${width}.png`) });
    expect(calls).toHaveLength(before);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(line).toContainText("2 games confirmed live");
    observed = now + 46_000;
    await page.clock.setFixedTime(new Date(observed));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(line).not.toContainText("confirmed live");
    await expect(count(page)).toHaveCount(0);
    expect(calls).toHaveLength(before);
    scores[3].done = true;
    scores[3].phase = "final";
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(line).toContainText("1 game confirmed live");
    await expect(line).toContainText("2 of 4 games played (confirmed only)");
    await expect(page.getByRole("link", { name: "Live 1 game in progress", exact: true })).toBeVisible();
  });
}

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

for (const theme of ["light-euroleague", "dark-euroleague"]) {
  test(`fixture score layouts in ${theme}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(value => localStorage.setItem("euroleague-theme", value), theme);
    const { year, rows, scores } = await fixtures(page, 3);
    Object.assign(rows[0].localTeam, { name: "Anadolu Efes Istanbul", abbreviatedName: "Anadolu Efes Istanbul" });
    Object.assign(rows[0].roadTeam, { name: "Partizan Mozzart Bet Belgrade", abbreviatedName: "Partizan Mozzart Bet Belgrade" });
    scores[0].score = [108, 110];
    scores[1].delayed = true;
    scores[2].phase = "finalizing";
    for (const route of ["home", "games?phase=RS&round=13"]) {
      await page.goto(`/${year}/${route}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const first = card(page, 1);
      await first.scrollIntoViewIfNeeded();
      await expect(first).toContainText("02:18");
      await page.evaluate(() => document.fonts.ready);
      await expect(first).toHaveCSS("opacity", "1");
      if (route !== "home") await expect(first.locator(".fixture-center")).toHaveCSS("opacity", "1");
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 960 });
        await first.scrollIntoViewIfNeeded();
        await expect.poll(() => page.evaluate(() =>
          [document.documentElement, ...document.querySelectorAll("[data-fixture-code]")].some(el => el.scrollWidth > el.clientWidth + 1),
        )).toBeFalsy();
        await first.screenshot({ path: info.outputPath(`${route.split("?")[0]}-${width}.png`) });
      }
    }
  });
}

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

test("Team keeps one Header selection across two visible placements and restores the road club row", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 2400 });
  const { year, rows, calls } = await fixtures(page, 1);
  const game = rows[0];
  const club = game.roadTeam.clubCode;
  await serveGame(page, year, game);
  await page.route(`**/api/seasons/${year}/teams/${club}/games*`, route =>
    route.fulfill({ json: { games: rows, pagination: { hasMore: false } } }));
  await page.goto(`/${year}/teams/${club}`);
  const chip = placement(page, "team-chip");
  const row = placement(page, "team-upcoming");
  await expect(chip).toContainText("82 - 85");
  await expect(row).toContainText("82 - 85");
  await expect(row).toContainText("OT1");
  const indicator = page.getByRole("link", { name: "Live 1 game in progress", exact: true });
  await expect(indicator).toBeVisible();
  await chip.evaluate(el => { el.style.display = "none"; });
  await expect(chip).toBeHidden();
  await expect(indicator).toBeVisible();
  await hide(row);
  await revisit(page, 46_000);
  await expect(indicator).toHaveCount(0);
  expect(calls).toEqual([[1]]);
  await row.evaluate(el => { el.style.display = ""; });
  await expect(indicator).toBeVisible();
  await openAndReturn(page, row, "Team");
  await page.getByRole("tab", { name: "Games", exact: true }).click();
  const next = placement(page, "team-games");
  await expect(next).toContainText("82 - 85");
  await openAndReturn(page, next, "Team");
  await page.getByRole("tab", { name: "Statistics", exact: true }).click();
  await revisit(page, 46_000);
  await expect(indicator).toHaveCount(0);
  expect(calls.every(keys => Array.isArray(keys) && keys.join() === "1")).toBe(true);
});

test("Team Games observes expanded rows and excludes postponed, cancelled and unrelated games", async ({ page }) => {
  // Keep the last row inside the viewport throughout expansion so this checks one visibility interval.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 1800 });
  const { year, rows, calls } = await fixtures(page, 10);
  const club = rows[0].localTeam.clubCode;
  for (const row of rows) Object.assign(row, { localTeam: rows[0].localTeam, roadTeam: rows[0].roadTeam, status: "postponed" });
  rows[0].status = "cancelled";
  rows[1].status = "scheduled";
  rows[1].localTeam = { clubCode: "OTHER" };
  rows[9].status = "scheduled";
  await page.route(`**/api/seasons/${year}/teams/${club}/games*`, route =>
    route.fulfill({ json: { games: rows, pagination: { hasMore: false } } }));
  await page.goto(`/${year}/teams/${club}`);
  await page.getByRole("tab", { name: "Games", exact: true }).click();
  await expect(page.getByText("Postponed", { exact: true }).first()).toBeVisible();
  expect(calls).toEqual([]);
  // A game picked by hand stays featured, so the live one is only in the list.
  const featured = page.getByRole("region", { name: "Featured game" });
  await featured.getByRole("button", { name: "Later game" }).click();
  await expect(featured.getByRole("heading", { name: "Postponed" })).toBeVisible();
  await page.getByRole("button", { name: "Show all 9 fixtures", exact: true }).click();
  await expect(card(page, 10)).toBeInViewport();
  await expect(card(page, 10)).toContainText("85 - 82");
  await expect(featured.getByRole("heading", { name: "Postponed" })).toBeVisible();
  await expect(featured.getByRole("button", { name: "Live game" })).toBeVisible();
  expect(calls).toEqual([[10]]);
  await page.getByRole("button", { name: "Show fewer", exact: true }).click();
  await expect(card(page, 10)).toBeHidden();
  await revisit(page, 46_000);
  await expect(count(page)).toHaveCount(0);
});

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

test("Compare shows a newly published result over a cached round after the season ends", async ({ page }) => {
  const { year, rows: [game], calls } = await fixtures(page, 1);
  const club = game.localTeam.clubCode;
  await page.route(`**/api/seasons/${year}/format`, async route => {
    const data = await (await route.fetch()).json();
    data.format.status = "completed";
    await route.fulfill({ json: data });
  });
  await page.route(`**/api/seasons/${year}/teams/${club}/games*`, route => route.fulfill({ json: {
    games: [{ ...game, played: true, status: "completed", localScore: 80, roadScore: 75 }], pagination: { hasMore: false },
  } }));
  await page.goto(`/${year}/compare`);
  const row = page.getByRole("button", { name: /^Compare .+ and / });
  await expect(row).toBeVisible();
  // Keep the scheduled round cached while Team learns the official result.
  await page.evaluate(path => {
    history.pushState(null, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/${year}/teams/${club}`);
  await expect(page.getByText("80-75", { exact: true }).first()).toBeVisible();
  await page.goBack();
  await expect(row).toContainText("80-75");
  await expect(count(page)).toHaveCount(0);
  expect(calls).toEqual([]);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

test("Compare keeps the clubs, score and live state in one pick, including a missing score", async ({ page }) => {
  const { year, rows, scores } = await fixtures(page, 4);
  await page.setViewportSize({ width: 390, height: 950 });
  Object.assign(scores[0], { score: [62, 58], period: "Q3", clock: "04:12" });
  Object.assign(scores[1], { score: [77, 77], period: "Q4", clock: "00:41" });
  rows[2].scheduledAt = new Date(now + 3600_000).toISOString();
  rows[3].scheduledAt = new Date(now + 7200_000).toISOString();
  await page.goto(`/${year}/compare`);
  const picks = page.getByRole("button", { name: /^Compare .+ and / });
  await expect(picks).toHaveCount(4);
  for (const [index, clock] of ["04:12", "00:41"].entries()) {
    const pick = picks.nth(index);
    await expect(pick).toContainText(rows[index].localTeam.abbreviatedName);
    await expect(pick).toContainText(rows[index].roadTeam.abbreviatedName);
    await expect(pick).toContainText(scores[index].score.join("-"));
    await expect(pick).toContainText(clock);
    await expect(pick.locator("a")).toHaveCount(0);
    await expect(card(page, index + 1)).toHaveAccessibleName(new RegExp(clock));
  }
  await expect(page.getByRole("heading", { name: "Live now" })).toBeVisible();

  Object.assign(scores[0], { score: null, period: null, clock: null, revision: 2 });
  await page.reload();
  await expect(picks.first().locator(".matchup-tip")).toHaveText(/^(18:00|0?6:00\s*PM)$/i);
  await expect(picks.first()).not.toContainText("Awaiting update");
  await expect(picks.first()).toContainText(rows[0].localTeam.abbreviatedName);
  await expect(picks.first()).toContainText(rows[0].roadTeam.abbreviatedName);
  await expect(picks.nth(1)).toContainText("77-77");
  await page.getByRole("tab", { name: "Players" }).click();
  await expect(picks.nth(1)).toContainText("77-77");
  await expect(picks.nth(1)).toContainText("PIR");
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

for (const source of ["recap", "phase"]) {
  test(`Season Overview clears both Live counts when the ${source} publishes ahead of the schedule`, async ({ page }) => {
    const { year, rows, calls } = await fixtures(page, 1);
    const game = Object.assign(rows[0], { phaseCode: source === "phase" ? "FF" : "RS" });
    if (source === "phase") {
      await page.route(`**/api/seasons/${year}/phases`, route => route.fulfill({ json: {
        phases: [{ code: "RS", name: "Regular Season" }, { code: "FF", name: "Final Four" }],
      } }));
    }
    await page.goto(`/${year}/home`);
    await expect(card(page, 1)).toContainText("Live · OT1");
    await expect(count(page)).toHaveText("1");
    const result = { ...game, played: true, status: "completed", localScore: 80, roadScore: 75 };
    let publish;
    const checking = new Promise(resolve => { publish = resolve; });
    await page.route(`**/api/seasons/${year}/games?*`, async route => {
      const params = new URL(route.request().url()).searchParams;
      const match = source === "recap" ? params.get("status") === "played" : params.get("phase") === "FF";
      if (!match) return route.fallback();
      await checking;
      return route.fulfill({ json: { games: [result], pagination: { total: 1, hasMore: false } } });
    });
    await page.getByRole("link", { name: "Overview", exact: true }).click();
    await expect(placement(page, "season-overview")).toContainText("85 - 82");
    await expect(count(page)).toHaveText("1");
    publish();
    await expect(page.getByText("Defining games", { exact: true }).first()).toBeVisible({ timeout: 20000 });
    await expect(card(page, 1)).toHaveCount(0);
    await uncounted(page);
    // Home still holds the schedule and round it read before publication.
    await page.getByLabel("Home", { exact: true }).click();
    await expect(card(page, 1).locator(".score")).toHaveText(["80", "75"]);
    await expect(card(page, 1)).not.toContainText("Live");
    await uncounted(page);
    expect(calls).toEqual([[1]]);
    expect(await page.evaluate(() => window.feeds.length)).toBe(0);
  });
}

test("Home shows a published round result over an older schedule without requesting its score", async ({ page }) => {
  const { year, rows, calls } = await fixtures(page, 2);
  const result = { ...rows[0], played: true, status: "completed", localScore: 80, roadScore: 75 };
  await page.route(`**/api/seasons/${year}/games?*`, route => {
    if (!new URL(route.request().url()).searchParams.has("round")) return route.fallback();
    return route.fulfill({ json: { games: [result, rows[1]], pagination: { total: 2, hasMore: false } } });
  });
  await page.goto(`/${year}/home`);
  await expect(card(page, 2)).toContainText("Live · OT1");
  await expect(card(page, 1).locator(".score")).toHaveText(["80", "75"]);
  await expect(card(page, 1)).not.toContainText("Live");
  await expect(page.locator("main h1 + p")).toContainText("1 game confirmed live · 1 of 2 games played");
  await expect(count(page)).toHaveText("1");
  expect(calls).toEqual([[2]]);
});

// Pages do not hand results to each other. Whichever one loads a result first must end the live score for all.
for (const source of ["Team", "Compare", "Postseason"]) {
  test(`Home shows a result that ${source} loaded over its older schedule`, async ({ page }) => {
    const { year, rows: [game], calls } = await fixtures(page, 1);
    const home = game.localTeam, away = game.roadTeam;
    await serveGame(page, year, game);
    await page.route(`**/api/seasons/${year}/teams/*/games*`, route => route.fulfill({ json: {
      games: [{ ...game, played: true, status: "completed", localScore: 80, roadScore: 75 }], pagination: { hasMore: false },
    } }));
    await page.route(`**/api/seasons/${year}/postseason-series`, route => route.fulfill({ json: { series: [{
      phaseCode: "PO", clubA: home, clubB: away, gamesPlayed: 1, clubAWins: 1, clubBWins: 0, winnerClubCode: null,
      games: [{ gameCode: game.gameCode, roundNumber: 1, scheduledAt: game.scheduledAt, winnerClubCode: home.clubCode,
        localClubCode: home.clubCode, roadClubCode: away.clubCode, localScore: 80, roadScore: 75 }],
    }] } }));
    await page.goto(`/${year}/home`);
    await expect(card(page, 1)).toContainText("Live · OT1");
    await expect(count(page)).toHaveText("1");
    const paths = { Team: `teams/${home.clubCode}`, Postseason: "postseason",
      Compare: `compare?view=teams&teamA=${home.clubCode}&teamB=${away.clubCode}` };
    // Navigate inside the app, so Home keeps the schedule it has already loaded.
    await page.evaluate(path => {
      history.pushState(null, "", path);
      dispatchEvent(new PopStateEvent("popstate"));
    }, `/${year}/${paths[source]}`);
    await expect(count(page)).toHaveCount(0);
    await page.goBack();
    await expect(card(page, 1).locator(".score")).toHaveText(["80", "75"]);
    await expect(card(page, 1)).not.toContainText("Live");
    await uncounted(page);
    await expect(page.locator("main").getByRole("link", { name: "Follow live" })).toHaveCount(0);
    // The game's own report is still the older copy too.
    await card(page, 1).click();
    await expect(page.getByRole("tablist", { name: "Game detail" })).toBeVisible();
    await expect(page.locator("main")).toContainText(/80[^\d]*75/);
    expect(await page.evaluate(() => window.feeds.length)).toBe(0);
    expect(calls).toEqual([[1]]);
  });
}

test("a halt before tip-off keeps the scheduled time on the cards", async ({ page }) => {
  const { year, rows, calls, scores } = await fixtures(page, 1);
  rows[0].scheduledAt = new Date(now + 180_000).toISOString();
  Object.assign(scores[0], { status: "halted", done: true, delayed: true, phase: "waiting", score: null, period: null, clock: null });
  for (const path of ["home", "games?phase=RS&round=13"]) {
    const before = calls.length;
    await page.goto(`/${year}/${path}`);
    await expect.poll(() => calls.length).toBe(before + 1);
    await expect(card(page, 1)).toContainText(/19:03|7:03/);
    await expect(card(page, 1)).not.toContainText("Awaiting");
    // Scrolling the same card away and back does not ask the halted feed again.
    for (let i = 0; i < 2; i++) {
      await hide(card(page, 1));
      await hide(card(page, 1), "");
    }
    expect(calls).toHaveLength(before + 1);
  }
});

test("Season Overview keeps long club names intact beside a live result at 320px", async ({ page }) => {
  const { year, rows, scores } = await fixtures(page, 1);
  rows[0].localTeam.abbreviatedName = "Fenerbahce";
  rows[0].roadTeam.abbreviatedName = "Panathinaikos";
  scores[0].score = [101, 103];
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(`/${year}/overview`);
  const link = placement(page, "season-overview");
  await expect(link).toContainText("101 - 103");
  await expect(link).toContainText("OT1");
  await page.evaluate(() => document.fonts.ready);
  for (const name of ["Fenerbahce", "Panathinaikos"]) {
    const club = link.getByText(name, { exact: true });
    await expect(club).toBeVisible();
    expect(await club.evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getClientRects().length;
    })).toBe(1);
  }
  expect(await link.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(link.locator(".leading-score")).toHaveText("103");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  const score = await link.locator(".update-score").boundingBox();
  for (const club of await link.locator(".update-club").all()) {
    const side = await club.boundingBox();
    expect(side.y + side.height <= score.y || side.y >= score.y + score.height).toBe(true);
  }
  expect(await link.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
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

// Returning to the current season can still refresh its visible score. Isolate the historical page's requests.
test("Season Overview for a completed season never requests live scores", async ({ page }) => {
  const { year, calls } = await fixtures(page, 1);
  await page.goto(`/${year - 1}/overview`);
  await expect(page.getByRole("heading", { name: "Defining games" })).toBeVisible({ timeout: 20000 });
  await expect(placement(page, "season-overview")).toHaveCount(0);
  expect(calls).toEqual([]);
});

async function seededClubs(page, year) {
  const { standings } = await (await page.request.get(api + `/seasons/${year}/phases/RS/standings`)).json();
  const { teams } = await (await page.request.get(api + `/seasons/${year}/teams`)).json();
  return position => teams.find(team => team.clubCode === standings.find(row => row.basic.position === position).clubCode);
}

test("Postseason race links only the real fixture and leaves the projected bracket alone", async ({ page }) => {
  const { year, rows, calls } = await fixtures(page, 1);
  const seed = await seededClubs(page, year);
  const game = Object.assign(rows[0], { localTeam: seed(6), roadTeam: seed(7) });
  await serveGame(page, year, game);
  await page.goto(`/${year}/postseason`);
  const projected = page.getByText("Projected", { exact: true }).first();
  await expect(projected).toBeVisible();
  await expect(placement(page, "matchup")).toHaveCount(0);
  const action = placement(page, "race");
  await action.scrollIntoViewIfNeeded();
  await expect(action).toContainText("85 - 82");
  const list = page.getByRole("list", { name: "Games that move the bracket" });
  await expect(list.locator('a[href*="/compare"]')).toHaveAttribute("href",
    `/${year}/compare?view=teams&teamA=${game.localTeam.clubCode}&teamB=${game.roadTeam.clubCode}&game=${game.gameCode}`);
  expect(calls).toEqual([[1]]);
  await openAndReturn(page, action, "Postseason");
  await expect(projected).toBeVisible();
});

test("Postseason can feature a live game outside both cutoff zones", async ({ page }) => {
  const { year, rows, calls } = await fixtures(page, 2);
  const seed = await seededClubs(page, year);
  Object.assign(rows[0], { localTeam: seed(6), roadTeam: seed(7), scheduledAt: new Date(now + 3600000).toISOString() });
  Object.assign(rows[1], { localTeam: seed(2), roadTeam: seed(3) });
  await page.goto(`/${year}/postseason`);
  const lead = page.locator(".lead .event-body");
  await expect(lead).toHaveAttribute("data-fixture-code", "9002");
  await expect(lead).toContainText("85 - 82");
  await expect(lead).toContainText("OT1 · 02:18");
  await expect(lead).toContainText(seed(2).abbreviatedName);
  await expect(lead).toContainText(seed(3).abbreviatedName);
  expect(calls).toEqual([[2]]);
});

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

for (const theme of ["light-euroleague", "dark-euroleague"]) {
  test(`compact live fixtures in ${theme}`, async ({ page }, info) => {
    test.setTimeout(100_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(value => localStorage.setItem("euroleague-theme", value), theme);
    const { year, rows, scores } = await fixtures(page, 1);
    const seed = await seededClubs(page, year);
    const team = (position, name) => ({ ...seed(position), name, abbreviatedName: name });
    const game = Object.assign(rows[0], {
      localTeam: team(6, "Partizan Mozzart Bet Belgrade"), roadTeam: team(7, "Anadolu Efes Istanbul"),
    });
    scores[0].score = [108, 110];
    const club = game.roadTeam.clubCode;
    await serveGame(page, year, game);
    await page.route(`**/api/seasons/${year}/teams/${club}/games*`, route =>
      route.fulfill({ json: { games: rows, pagination: { hasMore: false } } }));
    const paths = [
      ["teams/" + club, "team-upcoming"], ["teams/" + club, "team-games"], ["compare", "compare-round"],
      [`compare?teamA=${club}&teamB=${game.localTeam.clubCode}&game=${game.gameCode}`, "compare-game"],
      ["overview", "season-overview"], ["postseason", "race"],
    ];
    for (const [path, name] of paths) {
      await page.goto(`/${year}/${path}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      if (name === "team-games") await page.getByRole("tab", { name: "Games", exact: true }).click();
      const link = placement(page, name);
      await link.scrollIntoViewIfNeeded();
      await expect(link).toContainText("OT1");
      await expect(link).toHaveAccessibleName(/108.*110|110.*108/);
      await page.evaluate(() => document.fonts.ready);
      const row = ["race", "compare-round"].includes(name) ? link.locator("..") : link;
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 960 });
        await link.scrollIntoViewIfNeeded();
        await expect.poll(() => row.evaluate(el => {
          for (let node = el; node; node = node.parentElement) {
            if (getComputedStyle(node).opacity === "0") return "invisible";
          }
          return el.scrollWidth > el.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1 ? "overflow" : "fits";
        }), { message: name + " at " + width }).toBe("fits");
        await row.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await expect.poll(() => link.evaluate(el => {
          const rect = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        })).toBe(true);
        await row.screenshot({ path: info.outputPath(`${name}-${width}.png`) });
      }
    }
  });
}

test("Team keeps its ordinary controls on a denied Header and prefers a newly published result on return", async ({ page }) => {
  const { year, rows } = await fixtures(page, 1);
  const game = rows[0];
  const club = game.roadTeam.clubCode;
  await page.setViewportSize({ width: 1366, height: 2400 });
  const denied = [];
  await page.route("**/api/live/games?*", route => {
    denied.push({ url: route.request().url(), page: page.url() });
    return route.fulfill({ status: 403, json: { error: "private provider error" } });
  });
  await page.route(`**/api/seasons/${year}/teams/${club}/games*`, route =>
    route.fulfill({ json: { games: rows, pagination: { hasMore: false } } }));
  await serveGame(page, year, { ...game, played: true, status: "completed", localScore: 93, roadScore: 95 });
  await page.goto(`/${year}/teams/${club}`);
  const link = placement(page, "team-upcoming");
  await link.scrollIntoViewIfNeeded();
  await expect.poll(() => denied.length).toBeGreaterThan(0);
  await expect(link.locator("time")).toHaveAttribute("datetime", game.scheduledAt);
  await expect(link).not.toContainText("Awaiting update");
  await expect(page.locator("main")).not.toContainText("private provider error");
  // Check the browser retains the modified click without opening an unmocked tab.
  const modified = await link.evaluate(el => {
    let handled;
    document.addEventListener("click", event => {
      handled = event.defaultPrevented;
      event.preventDefault();
    }, { once: true });
    el.dispatchEvent(new MouseEvent("click", { ctrlKey: true, bubbles: true, cancelable: true }));
    return handled;
  });
  expect(modified).toBe(false);
  const before = denied.length;
  await link.click();
  await expect(page.getByRole("tablist", { name: "Game detail" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Team", exact: true }).first().click();
  await expect(link).toBeFocused();
  await expect(link).toContainText("95 - 93");
  await expect(link).toContainText("Final");
  expect(denied).toHaveLength(before);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

test("Home keeps all five evening finals at 01:11 and after a reload the next evening", async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 1100 });
  const { year, rows, scores, calls } = await fixtures(page, 5);
  const tips = ["17:00", "19:00", "20:00", "20:05", "20:30"];
  rows.forEach((row, i) => {
    row.scheduledAt = "2026-12-23T" + tips[i] + ":00+01:00";
    Object.assign(scores[i], { score: [80 + i, 73], phase: "final", period: "Q4", done: true, clock: "00:00" });
  });
  const verify = async () => {
    await expect(page.locator("main h1 + p")).toHaveText("5 of 5 games played");
    for (let i = 0; i < 5; i++) {
      await expect(card(page, i + 1)).toContainText("Final");
      await expect(card(page, i + 1).locator(".score")).toHaveText([String(80 + i), "73"]);
    }
    await expect(count(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.feeds)).toEqual([]);
  };
  await page.clock.setFixedTime(new Date("2026-12-24T01:11:00+01:00"));
  await page.goto(`/${year}/home`);
  await verify();
  expect(calls.flat().sort()).toEqual([1, 2, 3, 4, 5]);
  calls.length = 0;
  await page.clock.setFixedTime(new Date("2026-12-24T23:09:00+01:00"));
  await page.reload();
  await card(page, 1).scrollIntoViewIfNeeded();
  await expect.poll(() => calls).toEqual([[1, 2, 3, 4, 5]]);
  await verify();
});
