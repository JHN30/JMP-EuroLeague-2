import { test, expect } from "@playwright/test";

const api = "http://localhost:3000/api";
const now = Date.parse("2026-12-03T19:00:00+01:00");
const card = (page, code) => page.locator(`[data-fixture-code="${code}"]`);

test.use({ timezoneId: "Europe/Belgrade" });
test.beforeEach(async ({ page, request }) => {
  expect((await (await request.get(api + "/health")).json()).target).toBe("local");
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
    ...games[i % games.length], gameCode: i + 1, phaseCode: "RS", roundNumber: 13, roundName: "Round 13",
    played: false, status: "scheduled", scheduledAt: new Date(now - 60 * 60_000 + i * 1000).toISOString(),
  }));
  const calls = [];
  const scores = rows.map(row => ({
    key: `E${year}:${row.gameCode}`, phase: "in-progress", score: [85, 82], period: "OT1", clock: "02:18",
    opensAt: now - 3600_000, scheduled: false, done: false, delayed: false,
    revision: 1, validAt: new Date(now).toISOString(),
  }));
  await page.route("**/api/live**", route => {
    const url = new URL(route.request().url());
    const keys = url.searchParams.get("games")?.split(",").map(Number);
    calls.push(keys ?? url.pathname);
    if (!keys) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { games: keys.map(code => scores[rows.findIndex(row => row.gameCode === code)]) } });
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
  const { year, calls, scores } = await fixtures(page);
  await page.goto(`/${year}/home`);
  const list = page.locator("#upcoming-games-list");
  await list.scrollIntoViewIfNeeded();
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
  await expect(card(page, 1)).toContainText("Updates delayed");
  await expect(card(page, 1).locator(".score")).toHaveText(["83", "82"]);
  expect(calls.every(Array.isArray)).toBe(true);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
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
  await page.getByRole("tab", { name: /^(Round )?14$/ }).click();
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
    await page.setViewportSize({ width: home ? 390 : 1024, height: 740 });
    const { year, rows } = await fixtures(page);
    const code = home ? 6 : 2;
    const path = `/${year}/${home ? "home" : "games?phase=RS&round=13"}`;
    await page.route(`**/api/seasons/${year}/games/${code}`, route => route.fulfill({ json: { game: rows[code - 1] } }));
    await page.goto(path);
    if (home) await page.locator('[aria-controls="upcoming-games-list"]').click();
    const link = card(page, code);
    await link.scrollIntoViewIfNeeded();
    await expect(link).toContainText("02:18");
    const before = await page.evaluate(() => window.scrollY);
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/games/[^/]*${code}$`));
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

test("Games returns from a published detail to the cached round without requesting that score again", async ({ page }) => {
  const { year, rows, calls } = await fixtures(page, 1);
  const path = `/${year}/games?phase=RS&round=13`;
  const game = { ...rows[0], played: true, status: "completed", localScore: 84, roadScore: 82 };
  await serveGame(page, year, game);
  await page.goto(path);
  await expect(card(page, 1)).toContainText("Live · OT1");
  await card(page, 1).click();
  await expect(page.getByRole("tablist", { name: "Game detail" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Games", exact: true }).first().click();
  await expect(card(page, 1).locator(".score-pill")).toHaveAttribute("aria-label", "Final score 84 to 82");
  await expect(card(page, 1)).toBeFocused();
  expect(calls).toEqual([[1]]);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

for (const width of [390, 1024]) {
  test(`passive Live navigation and round count at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1200 });
    const { year, calls, scores } = await fixtures(page, 4);
    scores[1].delayed = true;
    Object.assign(scores[2], { phase: "final", done: true });
    await page.goto(`/${year}/home`);
    await page.locator("#upcoming-games-list").scrollIntoViewIfNeeded();
    const line = page.locator("main h1 + p");
    await expect(line).toContainText("2 games confirmed live");
    await expect(line.getByRole("link")).toHaveAttribute("href", `/${year}/live`);
    const before = calls.length;
    if (width < 640) await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(page.getByRole("link", { name: /Live.*Games in progress/ })).toBeVisible();
    expect(calls).toHaveLength(before);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(line).not.toContainText("confirmed live");
    await expect(page.getByTitle("Games in progress")).toHaveCount(0);
    expect(calls).toHaveLength(before);
    scores[3].done = true;
    scores[3].phase = "final";
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(line).toContainText("1 game confirmed live");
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

async function openAndReturn(page, link, label, code = 1) {
  const origin = page.url();
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/games/[^/]*${code}$`));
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
  const indicator = page.getByRole("link", { name: /Live.*Games in progress/ });
  await expect(indicator).toBeVisible();
  await chip.evaluate(el => { el.style.display = "none"; });
  await expect(chip).toBeHidden();
  await expect(indicator).toBeVisible();
  await row.evaluate(el => { el.style.display = "none"; });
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
  await page.getByRole("button", { name: "Show all 9", exact: true }).click();
  await expect(card(page, 10)).toBeInViewport();
  await expect(card(page, 10)).toContainText("85 - 82");
  expect(calls).toEqual([[10]]);
  await page.getByRole("button", { name: "Show fewer", exact: true }).click();
  await expect(page.getByRole("link", { name: /Live.*Games in progress/ })).toHaveCount(0);
});

test("Compare keeps its picker and game link separate, validates the requested pair and retains home order", async ({ page }) => {
  const { year, rows, calls } = await fixtures(page, 2);
  const [game, other] = rows;
  other.status = "postponed";
  await serveGame(page, year, game);
  const home = game.localTeam.clubCode;
  const away = game.roadTeam.clubCode;
  const comparison = (a, b) => `/${year}/compare?view=teams&teamA=${a}&teamB=${b}&game=1`;
  await page.goto(`/${year}/compare`);
  const action = placement(page, "compare-round");
  await action.scrollIntoViewIfNeeded();
  await expect(action).toContainText("85 - 82");
  await expect(action).toHaveAttribute("href", /-1$/);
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
  Object.assign(game, { gameCode: 9999, scheduledAt: new Date(now + 360_000).toISOString() });
  scores[0].key = `E${year}:9999`;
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
  expect(calls).toEqual([[9999]]);
  scores[0].score = [80, 82];
  await link.evaluate(el => { el.style.display = "none"; });
  await expect(page.getByRole("link", { name: /Live.*Games in progress/ })).toHaveCount(0);
  await link.evaluate(el => { el.style.display = ""; });
  await expect(link).toContainText("80 - 82");
  await expect(page.locator("main h1")).toHaveText(before);
  await expect(recap).toBeVisible();
  await openAndReturn(page, link, "Overview", 9999);
  const seen = calls.length;
  await page.goto(`/${year - 1}/overview`);
  await expect(recap).toBeVisible({ timeout: 20000 });
  await expect(link).toHaveCount(0);
  expect(calls).toHaveLength(seen);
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
    `/${year}/compare?view=teams&teamA=${game.localTeam.clubCode}&teamB=${game.roadTeam.clubCode}&game=1`);
  expect(calls).toEqual([[1]]);
  await openAndReturn(page, action, "Postseason");
  await expect(projected).toBeVisible();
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
      { gameCode: 800 + row.gameCode, roundNumber: 1, scheduledAt: new Date(now - 86400000).toISOString(),
        localClubCode: row.roadTeam.clubCode, roadClubCode: row.localTeam.clubCode, localScore: 88, roadScore: 80 },
      { gameCode: row.gameCode, roundNumber: 2, scheduledAt: row.scheduledAt,
        localClubCode: row.localTeam.clubCode, roadClubCode: row.roadTeam.clubCode, localScore: null, roadScore: null },
    ],
  }));
  await page.route(`**/api/seasons/${year}/postseason-series`, route => route.fulfill({ json: { series } }));
  await serveGame(page, year, game);
  await page.goto(`/${year}/postseason`);
  const group = page.getByRole("group", { name: "3 v 6", exact: true });
  const before = await group.innerText();
  await group.getByRole("button").first().click();
  const action = placement(page, "matchup");
  await action.scrollIntoViewIfNeeded();
  await expect(action).toHaveAttribute("data-fixture-code", "1");
  await expect(action).toContainText("85 - 82");
  await expect(page.locator('a[href$="/games/801"]')).toContainText("88-80");
  expect(calls.at(-1)).toEqual([1]);
  await openAndReturn(page, action, "Postseason");
  await expect(action).toHaveAttribute("data-fixture-code", "1");
  scores[0].score = [80, 82];
  await page.getByRole("group", { name: "4 v 5", exact: true }).getByRole("button").first().click();
  await expect(action).toHaveAttribute("data-fixture-code", "2");
  await action.scrollIntoViewIfNeeded();
  await expect(action).toContainText("85 - 82");
  expect(calls.at(-1)).toEqual([2]);
  await group.getByRole("button").first().click();
  await action.scrollIntoViewIfNeeded();
  await expect(action).toContainText("80 - 82");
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
      gameCode: 9999, localTeam: team(6, "Partizan Mozzart Bet Belgrade"), roadTeam: team(7, "Anadolu Efes Istanbul"),
    });
    Object.assign(scores[0], { key: `E${year}:9999`, score: [108, 110] });
    const club = game.roadTeam.clubCode;
    await serveGame(page, year, game);
    await page.route(`**/api/seasons/${year}/teams/${club}/games*`, route =>
      route.fulfill({ json: { games: rows, pagination: { hasMore: false } } }));
    const paths = [
      ["teams/" + club, "team-upcoming"], ["teams/" + club, "team-games"], ["compare", "compare-round"],
      [`compare?teamA=${club}&teamB=${game.localTeam.clubCode}&game=9999`, "compare-game"],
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
  await expect(link).toContainText("Updates delayed");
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
