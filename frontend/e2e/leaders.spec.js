import { test, expect } from "@playwright/test";

// The rounds a stage has completed, which the volume minimums are multiplied by: its latest standings round, or the one before while
// that round still has a game to play.
async function roundsPlayed(request, api, phase) {
  const base = api.replace("/season-stats", "");
  const round = Number((await (await request.get(`${base}/phases/${phase}/standings`)).json()).round);
  const { games } = await (await request.get(`${base}/games`, { params: { phase, round, limit: 100 } })).json();
  return games.some((game) => game.played !== true) ? round - 1 : round;
}
// Every player's season three-point attempts in a stage, by person.
async function seasonAttempts(request, api, phase) {
  const attempts = new Map();
  for (let offset = 0; ; offset += 100) {
    const data = await (await request.get(api, { params: { phase, mode: "accumulated", limit: 100, offset } })).json();
    for (const player of data.players) attempts.set(player.personKey, Number(player.traditional.threePointersAttempted));
    if (offset + 100 >= data.pagination.total) return attempts;
  }
}

test("the player cards rank one shared pool, in the order the API ranks each statistic", async ({ page, request }) => {
  const pages = [];
  page.on("request", (req) => {
    if (req.url().includes("/season-stats")) pages.push(req.url());
  });
  // The regular season, which has rounds (the season opens on its last stage).
  await page.goto("/2025/leaders?phase=RS");
  await expect(page.getByRole("heading", { name: "Points", exact: true })).toBeVisible({ timeout: 30_000 });
  // The players' links, not the loading rows (the pool waits for the standings).
  await expect(page.locator("main ol").first().locator("li a")).toHaveCount(5, { timeout: 30_000 });
  // One pool for every card: a few pages of the qualified players (half the rounds played in games), not a request per card (the
  // season totals for the volume minimums are read once besides).
  const poolPages = pages.filter((url) => new URL(url).searchParams.has("minGames"));
  expect(poolPages.length).toBeGreaterThan(0);
  expect(poolPages.length).toBeLessThanOrEqual(3);

  // The API the page called, asked directly for each statistic's own ranking.
  const pool = new URL(poolPages[0]);
  const api = `${pool.origin}${pool.pathname}`;
  const phase = pool.searchParams.get("phase");
  const qualifying = Math.ceil((await roundsPlayed(request, api, phase)) / 2);
  expect(pool.searchParams.get("minGames")).toBe(String(qualifying));
  const topOf = async (sort, order, limit) => {
    const response = await request.get(api, { params: { phase, mode: "perGame", sort, order, limit, minGames: qualifying } });
    return (await response.json()).players;
  };
  // The players a card links to, in its order.
  const cardKeys = async (title) => {
    const card = page.getByRole("heading", { name: title, exact: true }).locator("xpath=ancestor::*[.//ol][1]");
    const hrefs = await card.locator("ol > li a").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    return hrefs.map((href) => href.split("/").at(-1).split("-").at(-1).toUpperCase());
  };
  // Polled, since a card's rows can still be animating in under a busy test run.
  const expectSame = async (title, players) => expect.poll(() => cardKeys(title)).toEqual(players.map((player) => player.personKey));

  for (const [title, sort] of [["Points", "pointsScored"], ["Assists", "assists"], ["Turnovers", "turnovers"]]) {
    await expectSame(title, await topOf(sort, "desc", 5));
  }
  // 3-point %: the API's 100 best, then 2 three-point attempts a game over the rounds played, from the season totals.
  const minimum = 2 * (await roundsPlayed(request, api, phase));
  const attempts = await seasonAttempts(request, api, phase);
  const threes = (await topOf("threePointersPercentage", "desc", 100)).filter(
    (player) => player.traditional.threePointersPercentage !== null && attempts.get(player.personKey) >= minimum,
  );
  await expectSame("3-point %", threes.slice(0, 5));
});

test("the player board sorts the shared league list as the API sorts each statistic, and reuses it for sorting and pagination", async ({ page, request }) => {
  const calls = [];
  page.on("request", (req) => {
    if (req.url().includes("/season-stats")) calls.push(req.url());
  });
  const boardKeys = async () => {
    const hrefs = await page.locator("main ol a[href*='/players/']").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    return hrefs.map((href) => href.split("/").at(-1).split("-").at(-1).toUpperCase());
  };
  const open = async (query) => {
    await page.goto(`/2025/leaders?phase=RS&${query}`);
    await expect(page.getByText(/Showing 1-25 of \d+ players/)).toBeVisible({ timeout: 30_000 });
  };

  await open("metric=pointsScored");
  // The API the page called, asked directly for each statistic's own order.
  const list = new URL(calls[0]);
  const api = `${list.origin}${list.pathname}`;
  const phase = list.searchParams.get("phase");
  // Qualified: half the rounds played in games, rounded up.
  const qualifying = Math.ceil((await roundsPlayed(request, api, phase)) / 2);
  const sortedBy = async (sort, order, limit) => {
    const response = await request.get(api, { params: { phase, mode: "perGame", sort, order, limit, minGames: qualifying } });
    return (await response.json()).players;
  };
  const keys = (players) => players.slice(0, 25).map((player) => player.personKey);

  expect(await boardKeys()).toEqual(keys(await sortedBy("pointsScored", "desc", 25)));

  // Changing the statistic re-sorts the same list: no request, and the API's order.
  const before = calls.length;
  await page.getByLabel("Statistic", { exact: true }).selectOption("assists");
  await expect(page).toHaveURL(/metric=assists/);
  await expect.poll(boardKeys).toEqual(keys(await sortedBy("assists", "desc", 25)));
  expect(calls.length).toBe(before);

  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText(/Showing 26-50 of \d+ players/)).toBeVisible();
  expect(calls.length).toBe(before);

  // The fewest turnovers first, where equal values are many: the ties keep the API's order.
  await open("metric=turnovers&direction=asc");
  expect(await boardKeys()).toEqual(keys(await sortedBy("turnovers", "asc", 25)));

  // 3-point %: among players with 2 three-point attempts a game over the rounds played, from the season totals.
  await open("metric=threePointersPercentage");
  const minimum = 2 * (await roundsPlayed(request, api, phase));
  const attempts = await seasonAttempts(request, api, phase);
  const threes = (await sortedBy("threePointersPercentage", "desc", 100)).filter(
    (player) => player.traditional.threePointersPercentage !== null && attempts.get(player.personKey) >= minimum,
  );
  expect(await boardKeys()).toEqual(keys(threes));
});

test("the header says when the stage's latest round is still being played, and nothing once it is complete", async ({ page, request }) => {
  const base = "http://localhost:3000/api/seasons/2026";
  const round = Number((await (await request.get(`${base}/phases/RS/standings`)).json()).round);
  const { games } = await (await request.get(`${base}/games`, { params: { phase: "RS", round, limit: 100 } })).json();
  const played = games.filter((game) => game.played === true).length;
  await page.goto("/2026/leaders?phase=RS");
  const header = page.locator("main section").first();
  await expect(header.getByRole("heading", { name: "Leaders" })).toBeVisible();
  // The postponed-games line is only for clubs missing a game from a completed round, never for the round being played.
  if (played < games.length) {
    await expect(header).toContainText(`Round ${round} in progress · ${played} of ${games.length} games played.`, { timeout: 30_000 });
    await page.getByRole("tab", { name: "Teams" }).click();
    await expect(header).toContainText(`Round ${round} in progress`);
  } else {
    await expect(page.locator("main .board-row-link").first()).toBeVisible({ timeout: 30_000 });
    await expect(header).not.toContainText("in progress");
  }

  // A finished season has no round in progress.
  await page.goto("/2025/leaders?phase=RS");
  await expect(page.locator("main .board-row-link").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("main section").first()).not.toContainText("in progress");
});

test("a player board ranks from a share of the games played, sorts from its value heading and resets its filters", async ({ page }) => {
  await page.goto("/2026/leaders?metric=pointsScored");
  const games = page.getByRole("combobox", { name: "Minimum games played" });
  // Half the games played by default, rounded up.
  const rounds = await roundsPlayed(page.request, "http://localhost:3000/api/seasons/2026/season-stats", "RS");
  await expect(games).toHaveValue("50", { timeout: 30_000 });
  await expect(games.locator("option:checked")).toHaveText(`Games: 50% · ${Math.ceil(rounds / 2)}+`);
  const gamesShown = () => page.locator("main .board-row-link [title='Games played']").allTextContents();

  // Every game: only players who have played every completed round (a round in progress can give some one more), and the choice
  // is in the address.
  await games.selectOption("100");
  await expect(page).toHaveURL(/[?&]games=100/);
  await expect.poll(async () => (await gamesShown()).every((value) => Number(value) >= rounds)).toBe(true);

  // The value heading flips the order.
  const heading = page.getByRole("button", { name: /^PTS: highest first/ });
  await heading.click();
  await expect(page).toHaveURL(/[?&]direction=asc/);
  await expect(page.getByRole("button", { name: /^PTS: lowest first/ })).toBeVisible();

  // Reset puts the filters back to their defaults and keeps the order.
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(page).not.toHaveURL(/[?&]games=/);
  await expect(page).toHaveURL(/[?&]direction=asc/);
  await expect(page.getByRole("button", { name: "Reset", exact: true })).toHaveCount(0);
});

test("an advanced board ranks from the same share of the games played, and the API keeps to it", async ({ page, request }) => {
  await page.goto("/2026/leaders?scope=advanced&metric=per");
  const games = page.getByRole("combobox", { name: "Minimum games played" });
  const rounds = Number((await (await request.get("http://localhost:3000/api/seasons/2026/phases/RS/standings")).json()).round);
  await expect(games.locator("option:checked")).toHaveText(`Games: 50% · ${Math.ceil(rounds / 2)}+`, { timeout: 30_000 });
  await games.selectOption("100");
  await expect(page).toHaveURL(/[?&]games=100/);
  await expect(page.locator("main .board-row-link").first()).toBeVisible({ timeout: 30_000 });

  // The API ranks only players with the share's games, RAPM too (its games come from the season statistics).
  for (const metric of ["per", "rapm", "usgPct"]) {
    const data = await (await request.get("http://localhost:3000/api/seasons/2026/advanced/leaders", { params: { metric, games: "100", limit: 100 } })).json();
    expect(data.minGames).toBe(data.gamesPlayed);
    expect(data.entries.every((entry) => entry.games >= data.minGames)).toBe(true);
  }
  expect((await request.get("http://localhost:3000/api/seasons/2026/advanced/leaders", { params: { metric: "per", games: "33" } })).status()).toBe(400);
});

test("the advanced landing loads all 34 category cards from one batched cards request", async ({ page }) => {
  const cardCalls = [];
  const singleBoardCalls = [];
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("/advanced/leaders/cards")) cardCalls.push(url);
    else if (url.includes("/advanced/leaders")) singleBoardCalls.push(url);
  });

  await page.goto("/2025/leaders?scope=advanced");
  await expect(page.getByRole("heading", { name: "PER", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Block %", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("main ol").first().locator("li a")).toHaveCount(5, { timeout: 30_000 });

  expect(cardCalls).toHaveLength(1);
  expect(singleBoardCalls).toHaveLength(0);
});
