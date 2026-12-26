import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

async function openGames(page, season) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const live = await seasonSlug(page);
  await page.goto(`/${season ?? live}/games`);
  await expect(page.locator(".fixture-card").first()).toBeVisible({ timeout: 30_000 });
}

test("a round's games sit under one heading per day, in tip-off order, with undated games last", async ({ page }) => {
  const days = ["2026-11-05T12:00:00Z", "2026-11-05T13:30:00Z", "2026-11-06T12:00:00Z", null];
  await page.route(/\/api\/seasons\/[^/]+\/games\?.*round=\d+/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const base = body.games[0];
    body.games = days.map((scheduledAt, index) => ({ ...base, gameCode: 9100 + index, played: false, localScore: null, roadScore: null, scheduledAt }));
    await route.fulfill({ response, json: body });
  });
  await openGames(page);
  const expected = await page.evaluate(
    (dates) => dates.map((date) => new Date(date).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })),
    days.slice(0, 3),
  );
  const headings = page.locator(".fixture-day-heading");
  await expect(headings).toHaveCount(3);
  await expect(headings.nth(0)).toHaveText(`${expected[0]}2 games`);
  await expect(headings.nth(1)).toHaveText(`${expected[2]}1 game`);
  await expect(headings.nth(2)).toHaveText("Date to be confirmed1 game");
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(expected[0]) })).toBeVisible();
  // Each day's cards, in order, under their own heading.
  const perDay = await page.locator(".fixture-days > section").evaluateAll((sections) => sections.map((section) => section.querySelectorAll(".fixture-card").length));
  expect(perDay).toEqual([2, 1, 1]);
});

test("2000 season: every game card sits under a day heading", async ({ page }) => {
  await openGames(page, "2000");
  const orphans = await page.locator(".fixture-card").evaluateAll((cards) => cards.filter((card) => !card.closest("section")?.querySelector(":scope > h2.fixture-day-heading")).length);
  expect(orphans).toBe(0);
});

// Feature 40b: the games list's opt-in `cards=true` fields, from the running backend and the local data.
const API = "http://localhost:3000/api/seasons";

test("cards=true adds top scorers and overtimes; without it the reply is as before; any other value is a 400", async ({ page }) => {
  const plain = await (await page.request.get(`${API}/2025/games?phase=RS&round=1`)).json();
  for (const game of plain.games) {
    expect(game).not.toHaveProperty("topScorers");
    expect(game).not.toHaveProperty("overtimes");
  }
  const bad = await page.request.get(`${API}/2025/games?phase=RS&round=1&cards=yes`);
  expect(bad.status()).toBe(400);
  expect((await bad.json()).error.code).toBe("INVALID_CARDS");

  // A finished season's played games: each side's scorer is the side's real top scorer, and some game went to overtime.
  let overtimeGames = 0;
  for (let round = 1; round <= 34 && overtimeGames === 0; round += 1) {
    const { games } = await (await page.request.get(`${API}/2024/games?phase=RS&round=${round}&cards=true`)).json();
    for (const game of games) {
      expect(game.overtimes === null || Number.isInteger(game.overtimes)).toBe(true);
      if (game.overtimes >= 1) overtimeGames += 1;
    }
    if (round === 1) {
      const game = games.find((entry) => entry.played);
      const box = await (await page.request.get(`${API}/2024/games/${game.gameCode}/box-score`)).json();
      const best = Math.max(...box.playerStats.filter((row) => row.side === "local" && row.points !== null).map((row) => row.points));
      expect(game.topScorers.local.points).toBe(best);
      expect(game.overtimes).toBe(0);
    }
  }
  expect(overtimeGames).toBeGreaterThan(0);

  // A game still to play has no scorers.
  const { games: upcoming } = await (await page.request.get(`${API}/2026/games?status=scheduled&limit=1&cards=true`)).json();
  if (upcoming.length > 0) expect(upcoming[0].topScorers).toEqual({ local: null, road: null });
});

test("played cards show each side's top scorer and an overtime marker; a forfeit and a missing scorer show nothing", async ({ page }) => {
  const scorer = (name, points) => ({ personKey: `P${points}`, personName: name, headshotUrl: null, points });
  await page.route(/\/api\/seasons\/[^/]+\/games\?.*round=\d+/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const base = { ...body.games[0], played: true, gameStatus: "Result", scheduledAt: "2026-11-05T19:00:00Z" };
    body.games = [
      { ...base, gameCode: 9201, localScore: 88, roadScore: 76, overtimes: 0, topScorers: { local: scorer("VEZENKOV, SASHA", 24), road: scorer("NUNN, KENDRICK", 19) } },
      { ...base, gameCode: 9202, localScore: 95, roadScore: 93, overtimes: 1, topScorers: { local: scorer("ANTETOKOUNMPO-SPRINGFIELD, ALEXANDROS", 31), road: null } },
      { ...base, gameCode: 9203, localScore: 101, roadScore: 104, overtimes: 2, topScorers: { local: scorer("HEZONJA, MARIO", 28), road: scorer("LESSORT, MATHIAS", 26) } },
      { ...base, gameCode: 9204, gameStatus: "Walkover", localScore: 20, roadScore: 0, overtimes: null, topScorers: { local: null, road: null } },
    ];
    await route.fulfill({ response, json: body });
  });
  await openGames(page);
  const cards = page.locator(".fixture-card");
  await expect(cards).toHaveCount(4);
  await expect(cards.nth(0).locator(".fixture-scorer")).toHaveCount(2);
  await expect(cards.nth(0).locator(".fixture-date")).not.toContainText("OT");
  await expect(cards.nth(0).locator(".score-pill")).toHaveAttribute("aria-label", "Final score 88 to 76");
  await expect(cards.nth(1).locator(".fixture-scorer")).toHaveCount(1);
  await expect(cards.nth(1).locator(".fixture-date")).toContainText("Final · OT ·");
  await expect(cards.nth(2).locator(".fixture-date")).toContainText("Final · 2OT ·");
  await expect(cards.nth(3).locator(".fixture-scorer")).toHaveCount(0);
  await expect(cards.nth(3).locator(".fixture-date")).toContainText("Forfeit");
  // The card stays one link: nothing inside it is another link.
  expect(await cards.locator("a").count()).toBe(0);
});

// Feature 40c: upcoming cards carry both clubs' recent form (from the standings the page loads) and the arena.
test("cards=true carries the arena; without it there is none", async ({ page }) => {
  const plain = await (await page.request.get(`${API}/2025/games?phase=RS&round=1`)).json();
  for (const game of plain.games) expect(game).not.toHaveProperty("venueName");
  const { games } = await (await page.request.get(`${API}/2025/games?phase=RS&round=1&cards=true`)).json();
  expect(games.length).toBeGreaterThan(0);
  for (const game of games) expect(game.venueName === null || (typeof game.venueName === "string" && game.venueName.trim() !== "")).toBe(true);
  expect(games.some((game) => typeof game.venueName === "string")).toBe(true);
});

test("upcoming cards show both clubs' last five results and the arena; a missing form or arena shows nothing", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-04T12:00:00Z"));
  const club = (code, name) => ({ clubCode: code, name, abbreviatedName: name, tvCode: code, crestUrl: null });
  const form = (results) => results.map((result, index) => ({ resultOrdinal: index + 1, result }));
  await page.route(/\/api\/seasons\/[^/]+\/phases\/[^/]+\/standings/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const base = body.standings[0];
    body.standings = [
      { ...base, clubCode: "AAA", groupName: null, form: form(["L", "W", "W", "L", "W", "W", "W"]) },
      { ...base, clubCode: "BBB", groupName: null, form: form(["W", "L"]) },
      { ...base, clubCode: "CCC", groupName: null, form: [] },
    ];
    await route.fulfill({ response, json: body });
  });
  await page.route(/\/api\/seasons\/[^/]+\/games\?.*round=\d+/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const base = { ...body.games[0], played: false, status: "scheduled", localScore: null, roadScore: null, gameStatus: null, scheduledAt: "2026-11-05T19:00:00Z", topScorers: { local: null, road: null }, overtimes: null };
    body.games = [
      { ...base, gameCode: 9301, localTeam: club("AAA", "Alpha"), roadTeam: club("BBB", "Beta"), venueName: "Palacio de los Deportes Bilbao Arena Miribilla Long Name" },
      { ...base, gameCode: 9302, localTeam: club("CCC", "Gamma"), roadTeam: club("DDD", "Delta"), venueName: null },
    ];
    await route.fulfill({ response, json: body });
  });
  await openGames(page);
  const cards = page.locator(".fixture-card");
  await expect(cards).toHaveCount(2);
  await expect(page.locator(".game-filters")).not.toContainText(/last five/i);
  // The last five of seven, oldest first, with the standings table's label; two results when that is all there is.
  await expect(cards.nth(0).locator(".fixture-form")).toHaveCount(2);
  await expect(cards.nth(0).locator(".fixture-form").nth(0).locator(".badge")).toHaveText(["W", "L", "W", "W", "W"]);
  await expect(cards.nth(0).locator(".fixture-form").nth(0).locator("[aria-label]")).toHaveAttribute("aria-label", "Last 5: win, loss, win, win, win");
  await expect(cards.nth(0).locator(".fixture-form").nth(1).locator(".badge")).toHaveCount(2);
  await expect(cards.nth(0).locator(".fixture-venue")).toHaveAttribute("title", "Palacio de los Deportes Bilbao Arena Miribilla Long Name");
  // No form (an empty one, a club without a standings row) and no arena: nothing at all.
  await expect(cards.nth(1).locator(".fixture-form")).toHaveCount(0);
  await expect(cards.nth(1).locator(".fixture-venue")).toHaveCount(0);
  expect(await cards.locator("a").count()).toBe(0);
});

test("round controls keep hover local and leave unselected rounds neutral", async ({ page }) => {
  await page.goto("/2026/games?round=19");
  const picker = page.getByRole("combobox", { name: "Round", exact: true });
  await expect(picker).toHaveValue("19");
  await expect(page.locator(".game-filters")).toContainText("Local time");
  for (const name of ["Previous round", "Next round"]) {
    const arrow = page.getByRole("button", { name, exact: true });
    const background = await arrow.evaluate(el => getComputedStyle(el).backgroundColor);
    await arrow.hover();
    await expect(arrow).toHaveCSS("background-color", background);
    await expect(arrow.locator("svg")).toHaveCSS("transform", "none");
  }
  const neutral = await picker.evaluate(el => getComputedStyle(el).color);
  await picker.click();
  await expect(picker.locator("option:not(:checked)").first()).toHaveCSS("color", neutral);
  await page.keyboard.press("Escape");
  await picker.selectOption("20");
  await expect(page).toHaveURL(/round=20/);
  await expect(page.locator(".game-filters")).not.toContainText(/last five/i);
});

test("a failed next game lookup keeps the round picker usable without falling through to April", async ({ page }) => {
  await page.route(/\/api\/seasons\/2026\/games\?.*status=scheduled/, route => route.fulfill({ status: 503 }));
  await page.goto("/2026/games");
  await expect(page.getByText(/Could not find the next game/)).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".fixture-card")).toHaveCount(0);
  await page.getByRole("combobox", { name: "Round" }).selectOption("19");
  await expect(page.locator(".fixture-card")).toHaveCount(10);
  const previous = page.getByRole("button", { name: "Previous round" });
  await previous.press("Enter");
  await expect(page).toHaveURL(/round=18/);
  await expect(previous).toBeFocused();
});

test("a failed group lookup never broadens the requested group and retry restores it", async ({ page }) => {
  const pattern = "**/api/seasons/2015/phases/RS/standings*";
  await page.route(pattern, route => route.fulfill({ status: 503 }));
  await page.goto("/2015/games?phase=RS&round=1&group=A");
  await expect(page.getByText("Retry to see the requested group.")).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".fixture-card")).toHaveCount(0);
  await page.unroute(pattern);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".fixture-card")).toHaveCount(3);
  await expect(page.locator(".fixture-card").filter({ hasText: "Group A" })).toHaveCount(3);
  await expect(page).toHaveURL(/group=A/);
});

test("finished scoreboards keep player names readable at the old two-column breakpoint", async ({ page }) => {
  await page.goto("/2026/games?round=19");
  const scorers = page.locator(".fixture-scorer");
  await expect(scorers.first()).toBeVisible();
  for (const width of [320, 390, 720, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 880 });
    await page.evaluate(() => document.fonts.ready);
    expect(await scorers.evaluateAll(nodes => nodes.every(el => el.clientWidth > 30 && el.scrollWidth <= el.clientWidth + 1))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
