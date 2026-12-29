import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

// The Statistics and Trends tabs of an opened player comparison: data checks only.
const API = "http://localhost:3000/api/seasons";
// Two qualified players with the longest names, so a name that cannot fit shows up.
async function livePlayers(page) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  const { players } = await (await page.request.get(`${API}/${code}/season-stats?phase=RS&mode=perGame&limit=60&qualified=true`)).json();
  const [first, second] = [...players].sort((a, b) => b.playerName.length - a.playerName.length);
  return { slug, a: first, b: second };
}

async function openTab(page, slug, a, b, tab) {
  await page.goto(`/${slug}/compare?view=players&playerA=${a.personKey}&playerB=${b.personKey}`);
  await page.getByRole("tab", { name: tab, exact: true }).click({ timeout: 30_000 });
}

test("the Statistics tab holds the box score, the advanced numbers and the clubs", async ({ page }) => {
  test.setTimeout(150_000);
  const { slug, a, b } = await livePlayers(page);
  await openTab(page, slug, a, b, "Statistics");
  await expect(page.getByRole("region", { name: "Scoring", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".loading, [aria-busy=\"true\"]")).toHaveCount(0, { timeout: 30_000 });
  // There is no Advanced tab: its numbers are here.
  await expect(page.getByRole("tab", { name: "Advanced", exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Impact", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Rates", exact: true })).toBeVisible();
  const header = await page.getByRole("group", { name: "Players compared" }).innerText();
  expect(header).not.toContain(",");

  // The club rows: the record is the club's in the phase's standings.
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  const { standings } = await (await page.request.get(`${API}/${code}/phases/RS/standings`)).json();
  const basic = standings.find((row) => row.clubCode === a.clubCode)?.basic;
  if (basic) {
    const record = page.getByRole("region", { name: "The club", exact: true }).locator("li").first();
    await expect(record).toContainText(`${basic.gamesWon}-${basic.gamesLost}`);
  }

  // Per 100 possessions is shown, under Impact in the left column; the club is in the right.
  await expect(page.getByRole("region", { name: "Per 100 possessions", exact: true })).toBeVisible();

});

test("Trends keeps split counts and consistency visible and expands one metric at a time", async ({ page }) => {
  const { slug, a, b } = await livePlayers(page);
  await openTab(page, slug, a, b, "Trends");
  const form = page.getByRole("region", { name: "Recent form" });
  await expect(page.getByRole("group", { name: "Players compared" })).toHaveCount(1);
  const splits = page.getByRole("region", { name: "Splits" });
  const consistency = page.getByRole("region", { name: "Consistency" });
  for (const label of ["Home", "Away", "In wins", "In losses", "First half", "Second half"]) await expect(splits.getByRole("rowheader", { name: new RegExp(label) })).toBeVisible();
  for (const label of ["10+ point games", "Double-doubles", "PIR spread"]) await expect(consistency.locator("th", { hasText: label })).toBeVisible();
  const games = async (row) => parseInt(await splits.locator("tr", { hasText: row }).locator("td small").first().innerText(), 10);
  expect(await games("Home") + await games("Away")).toBe(await games("First half") + await games("Second half"));
  await form.getByRole("button", { name: /^Points/ }).click();
  await expect(form.getByRole("slider")).toHaveAttribute("max", "9");
  await form.getByRole("button", { name: /^Rebounds/ }).click();
  await expect(form.getByRole("slider")).toHaveAccessibleName("Rebounds game to inspect");
  await expect(form.getByRole("button", { name: /^Points/ })).toHaveAttribute("aria-expanded", "false");
  await expect(form.getByRole("button", { name: /^Minutes/ })).toBeVisible();
});

test("Trends draws negative PIR below zero and keeps every game accessible on narrow screens", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/2024/compare?view=players&playerA=011205&playerB=001926&phase=RS&tab=trends");
  const form = page.getByRole("region", { name: "Recent form" });
  await form.getByRole("button", { name: /^PIR/ }).press("Enter");
  await expect(form.locator(".selected-games")).toContainText("Hall · PIR −4");
  const point = await form.locator(".trace.left-side .selected-point").boundingBox();
  const zero = await form.locator(".tick.zero").boundingBox();
  expect(point.y + point.height / 2).toBeGreaterThan(zero.y);
  await form.getByRole("button", { name: "Older game" }).click();
  await expect(form.getByRole("slider")).toHaveAttribute("aria-valuetext", "1 game ago");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await form.getByRole("button", { name: "Game by game", exact: true }).click();
  await expect(form.getByRole("listitem")).toHaveCount(10);
  await expect(form.getByRole("listitem").first()).toContainText("−4");
  await expect(form.getByRole("listitem").first().getByRole("link")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

// A played game of a mocked log: the player's side, both clubs and the score, and his line.
function loggedGame(gameCode, { side, local, road, localScore, roadScore, points, valuation, day }) {
  return {
    gameCode,
    played: true,
    side,
    localTeam: { clubCode: local, tvCode: local, name: local, abbreviatedName: local },
    roadTeam: { clubCode: road, tvCode: road, name: road, abbreviatedName: road },
    localScore,
    roadScore,
    roundNumber: gameCode,
    scheduledAt: new Date(Date.UTC(2025, 9, day, 19)).toISOString(),
    timePlayed: 1500,
    points,
    totalRebounds: 4,
    assistances: 3,
    valuation,
  };
}

test("the Overview has the players once, and the meetings, teammates line and season highs from the game logs", async ({ page }) => {
  test.setTimeout(150_000);
  const { slug, a, b } = await livePlayers(page);
  // A and B met twice (A's club AAA against B's club BBB), and played one game on the same side.
  const logs = {
    [a.personKey]: [
      loggedGame(1, { side: "local", local: "AAA", road: "BBB", localScore: 90, roadScore: 80, points: 25, valuation: 30, day: 1 }),
      loggedGame(2, { side: "road", local: "BBB", road: "AAA", localScore: 85, roadScore: 70, points: 12, valuation: 9, day: 8 }),
      loggedGame(3, { side: "local", local: "AAA", road: "CCC", localScore: 77, roadScore: 75, points: 31, valuation: 33, day: 15 }),
      loggedGame(4, { side: "local", local: "AAA", road: "DDD", localScore: 60, roadScore: 70, points: 8, valuation: 4, day: 22 }),
    ],
    [b.personKey]: [
      loggedGame(1, { side: "road", local: "AAA", road: "BBB", localScore: 90, roadScore: 80, points: 18, valuation: 20, day: 1 }),
      loggedGame(2, { side: "local", local: "BBB", road: "AAA", localScore: 85, roadScore: 70, points: 22, valuation: 26, day: 8 }),
      loggedGame(4, { side: "local", local: "AAA", road: "DDD", localScore: 60, roadScore: 70, points: 14, valuation: 12, day: 22 }),
    ],
  };
  await page.route(/\/players\/([^/]+)\/games/, (route) => {
    const personKey = /\/players\/([^/]+)\/games/.exec(route.request().url())[1];
    const games = logs[personKey] ?? [];
    return route.fulfill({ json: { games, pagination: { limit: 100, offset: 0, total: games.length, hasMore: false } } });
  });
  await openTab(page, slug, a, b, "Overview");
  await expect(page.getByRole("heading", { name: "When they met" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".loading, [aria-busy=\"true\"]")).toHaveCount(0, { timeout: 30_000 });

  // The players are named once, in the header, with the lead line under it.
  await expect(page.getByRole("group", { name: "Players compared" })).toHaveCount(1);
  await expect(page.getByText(/ ahead in \d of 6 /)).toBeVisible();

  // The two meetings, newest first, with each player's PIR; game 4 was played together.
  const meetings = page.locator(".panel", { has: page.getByRole("heading", { name: "When they met" }) });
  await expect(meetings.getByText(/^Met 2 times/)).toBeVisible();
  await expect(meetings.getByText("Teammates: played 1 game together this season.")).toBeVisible();
  const rows = meetings.locator("li a");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute("href", /\/games\/[a-z0-9-]+-2$/);
  await expect(rows.nth(0)).toContainText("AAA 70-85 BBB");
  await expect(rows.nth(1)).toContainText("AAA 90-80 BBB");
  const latest = meetings.getByRole("table").first();
  await expect(latest.getByRole("columnheader")).toHaveText(["Player", "PTS", "REB", "AST", "STL", "BLK", "PIR"]);
  const cells = latest.getByRole("cell");
  await expect(cells.nth(0)).toHaveText("12");
  await expect(cells.nth(5)).toHaveText("9");
  await expect(cells.nth(6)).toHaveText("22");
  await expect(cells.nth(11)).toHaveText("26");

  // The season highs: A's best points game is game 3 (31), B's is game 2 (22); each links to its game.
  const highs = page.locator(".panel", { has: page.getByRole("heading", { name: "Season highs" }) });
  const pts = highs.locator("li").first();
  await expect(pts.locator("a").first()).toHaveAttribute("href", /\/games\/[a-z0-9-]+-3$/);
  await expect(pts.locator("a").first()).toContainText("31");
  await expect(pts.locator("a").last()).toHaveAttribute("href", /\/games\/[a-z0-9-]+-2$/);
  await expect(pts.locator("a").last()).toContainText("22");

});

test("players whose clubs have not met yet see the scheduled meetings, soonest first, each linking to its game", async ({ page }) => {
  test.setTimeout(120_000);
  const { slug, a, b } = await livePlayers(page);
  // The two players on clubs AAA and BBB, with no shared game, and two meetings of the clubs on AAA's schedule.
  await page.route(/\/api\/seasons\/[^/]+\/season-stats\?/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.players = body.players.map((player) => (player.personKey === a.personKey ? { ...player, clubCode: "AAA" } : player.personKey === b.personKey ? { ...player, clubCode: "BBB" } : player));
    await route.fulfill({ response, json: body });
  });
  await page.route(/\/players\/[^/]+\/games/, (route) => route.fulfill({ json: { games: [], pagination: { limit: 100, offset: 0, total: 0, hasMore: false } } }));
  const club = (code) => ({ clubCode: code, tvCode: code, name: code, abbreviatedName: code });
  const scheduled = (gameCode, local, road, month) => ({ gameCode, played: false, localTeam: club(local), roadTeam: club(road), roundNumber: gameCode, roundName: `Round ${gameCode}`, scheduledAt: new Date(Date.UTC(2027, month, 5, 19)).toISOString() });
  await page.route(/\/teams\/AAA\/games/, (route) =>
    route.fulfill({ json: { games: [scheduled(12, "AAA", "BBB", 0), scheduled(13, "AAA", "CCC", 1), scheduled(30, "BBB", "AAA", 2)], pagination: { limit: 100, offset: 0, total: 3, hasMore: false } } }),
  );
  await openTab(page, slug, a, b, "Overview");
  const meetings = page.locator(".panel", { has: page.getByRole("heading", { name: "When they met" }) });
  await expect(meetings.getByText("Their clubs have not met this season.")).toBeVisible({ timeout: 30_000 });
  await expect(meetings.getByText("Scheduled", { exact: true })).toBeVisible();
  const rows = meetings.locator("li a");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("AAA vs BBB");
  await expect(rows.nth(0)).toHaveAttribute("href", /\/games\/[a-z0-9-]+-12$/);
  await expect(rows.nth(1)).toContainText("AAA at BBB");

});

test("a player with no attempts has no shooting rank and accumulated totals preserve per-game club shares", async ({ page }) => {
  await page.goto("/2026/compare?view=players&playerA=007831&playerB=003842&phase=RS&tab=statistics");
  const shots = page.getByRole("region", { name: "Scoring", exact: true }).locator("li").filter({ hasText: "3PT %" });
  await expect(shots).toContainText("No attempts");
  await expect(shots).not.toHaveAttribute("data-better");
  const shares = page.getByRole("region", { name: "The club", exact: true }).locator("li").filter({ hasText: "Points share" });
  await expect(shares).toContainText("%");
  const before = await shares.locator("b").allTextContents();
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await page.getByLabel("Player comparison mode").selectOption("accumulated");
  await expect(page.getByText(/Totals apply to the box score/)).toBeVisible();
  await expect(shares.locator("b")).toHaveText(before);
  await expect(page.getByRole("button", { name: "Table", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(shots.locator(".stat-delta")).toHaveText("—");
  await expect(page.getByRole("region", { name: "Impact", exact: true })).toBeVisible();
});
