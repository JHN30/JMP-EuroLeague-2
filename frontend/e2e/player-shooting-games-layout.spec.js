import { test, expect } from "@playwright/test";
import { HEIGHT } from "./support/layout";
import { veteranPlayer } from "./support/player";
import { SHOT_ZONES, shotZone } from "../src/lib/shotZones.js";

// The player page's Games and Shooting tabs. The player is live; the game log (and the shot charts) are built from one of the player's real games so
// that each case has the shape it needs.
const API = "http://localhost:3000/api/seasons";
const crest = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>";

const LOG_URL = (url) => /\/api\/seasons\/[^/]+\/players\/[^/]+\/games$/.test(url.pathname);

// A log of `count` played games built from one of the player's real ones: they alternate home and away, every `lossEvery`th is lost
// and the stats and dates vary. `phases` gives the games phase names in turn.
async function logFor(page, { seasonCode, personKey }, { count = 40, lossEvery = 3, phases = [["RS", "Regular Season"]], rival } = {}) {
  const live = await (await page.request.get(`${API}/${seasonCode}/players/${personKey}/games?limit=100`)).json();
  const template = live.games.find((game) => game.played) ?? live.games[0];
  const tag = (club, name) => ({ ...club, abbreviatedName: name ?? club.abbreviatedName, name: name ?? club.name, tvCode: name ? "CZV" : club.tvCode, crestUrl: crest });
  const games = Array.from({ length: count }, (_, index) => {
    const home = index % 2 === 0;
    const won = lossEvery === 0 ? true : lossEvery === 1 ? false : (index + 1) % lossEvery !== 0;
    const mine = 70 + (index % 17);
    const theirs = won ? mine - 3 - (index % 9) : mine + 2 + (index % 11);
    const club = home ? template.localTeam : template.roadTeam;
    const other = tag(home ? template.roadTeam : template.localTeam, rival);
    const [phaseCode, phaseName] = phases[index % phases.length];
    return {
      ...template,
      gameCode: 9000 + index,
      played: true,
      side: home ? "local" : "road",
      phaseCode,
      phaseName,
      roundNumber: index + 1,
      roundName: null,
      scheduledAt: new Date(Date.UTC(2025, 9, 1 + index * 3, 18, 30)).toISOString(),
      localTeam: home ? tag(club) : other,
      roadTeam: home ? other : tag(club),
      localScore: home ? mine : theirs,
      roadScore: home ? theirs : mine,
      timePlayed: String(1500 + (index % 7) * 120),
      points: String(4 + ((index * 7) % 23)),
      totalRebounds: String(index % 9),
      assistances: String((index * 3) % 8),
      steals: String(index % 4),
      turnovers: String(index % 5),
      valuation: String(-2 + ((index * 5) % 31)),
      plusMinus: String((index % 21) - 10),
      fieldGoalsMade2: String(index % 6),
      fieldGoalsAttempted2: String((index % 6) + 3),
      fieldGoalsMade3: String(index % 4),
      fieldGoalsAttempted3: String((index % 4) + 2),
      freeThrowsMade: String(index % 5),
      freeThrowsAttempted: String((index % 5) + 1),
    };
  });
  return { games, pagination: { hasMore: false } };
}
const mockLog = async (page, payload) => {
  await page.unroute(LOG_URL).catch(() => {});
  await page.route(LOG_URL, (route) => route.fulfill({ json: payload }));
};

async function openTab(page, href, tab) {
  await page.goto(href);
  await page.getByRole("tab", { name: tab, exact: true }).click();
}

// The bar of a game in the chart and the value over (or under) it.
const chartBar = (page, index) => page.locator("#player-games-bars > ul > li:has(a)").nth(index).locator("a > div.relative");
const barParts = (bar) =>
  bar.evaluate((el) => {
    const [label, fill] = el.children;
    const top = (node) => (node ? node.getBoundingClientRect().top : null);
    return { text: label.textContent.trim(), label: top(label), bar: top(fill), hasBar: Boolean(fill) };
  });

test("the Games tab shows the highs, the splits, and the basic and advanced box scores of the game log", async ({ page }) => {
  test.setTimeout(150_000);
  const player = await veteranPlayer(page);
  const rival = "Meridianbet Crvena Zvezda Belgrade";
  const log = await logFor(page, player, { count: 40, phases: [["RS", "Regular Season"], ["RS", "Regular Season"], ["PO", "Play-offs"], ["F4", "Final Four"]], rival });
  // He starts every other game. Each game has advanced numbers: the first is 5 minutes (so no game PER), the sixth has
  // the best game score.
  log.games.forEach((game, index) => {
    game.started = index % 2 === 0;
    game.advanced = {
      secondsPlayed: index === 0 ? 300 : 1500,
      gameScore: index === 5 ? 30 : 5,
      gamePer: 12,
      trueShootingPct: 0.5,
      efgPct: 0.5,
      usagePct: 0.2,
      assistPct: 0.1,
      tovPct: 0.1,
      orbPct: 0.05,
      drbPct: 0.15,
      stealPct: 0.02,
      blockPct: 0.01,
    };
  });
  await mockLog(page, log);
  await openTab(page, player.href, "Games");
  const bars = page.locator("section.panel", { has: page.getByRole("heading", { name: "How each game went" }) });
  await expect(bars).toBeVisible({ timeout: 60_000 });
  const table = page.getByRole("region", { name: "Every game, box scores" });
  const splits = page.getByRole("region", { name: "Splits, per game" });
  const highs = page.getByRole("region", { name: "Season highs" });
  // The highs: the best game in points, rebounds, assists and PIR, each opening a game.
  await expect(highs.getByRole("link")).toHaveCount(4);
  await expect(highs.getByRole("link").first()).toHaveAttribute("href", /\/games\/[a-z0-9-]+-\d+$/);
  await expect(highs.getByRole("link").first()).toHaveAccessibleName(/PTS, the season high/);

  // The splits: eight rows; Started and Off the bench split the 40 games in two.
  const splitRows = splits.locator("tbody tr");
  await expect(splitRows).toHaveCount(8);
  await expect(splitRows.filter({ hasText: "Started" }).locator("td").nth(1)).toHaveText("20");
  await expect(splitRows.filter({ hasText: "Off the bench" }).locator("td").nth(1)).toHaveText("20");

  // The box scores: the new columns and the starter mark.
  for (const header of ["BLK", "FG", "PF", "FD"]) await expect(table.getByRole("columnheader", { name: header, exact: true })).toBeVisible();
  await expect(table.locator(".sr-only", { hasText: /^Started$/ }).first()).toBeAttached();

  // The Advanced numbers: the same games with the advanced columns; the 5-minute game has no PER, and the best game score
  // is in colour.
  const numbers = page.getByRole("tablist", { name: "Box score numbers" });
  await numbers.getByRole("tab", { name: "Advanced" }).click();
  for (const header of ["GmSc", "PER", "TS%", "eFG%", "USG%", "AST%", "TOV%", "ORB%", "DRB%", "STL%", "BLK%"]) {
    await expect(table.getByRole("columnheader", { name: new RegExp(`^${header}`) })).toBeVisible();
  }
  await expect(table.getByRole("columnheader", { name: "PTS", exact: true })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Sort by" }).selectOption("oldest");
  const firstGame = table.locator("tbody tr").first();
  await expect(firstGame.locator("td").nth(4)).toHaveText("—");
  await expect(firstGame.locator("td").nth(4)).toHaveAttribute("title", "Game PER is shown from 10 minutes played");
  await expect(firstGame.locator("td").nth(5)).toHaveText("50.0%");
  await expect(table.locator("td.text-primary", { hasText: "30.0" })).toHaveCount(1);
  await numbers.getByRole("tab", { name: "Basic" }).click();
  await page.getByRole("combobox", { name: "Sort by" }).selectOption("newest");

  // +/- goes below zero: the first game is -10 (its value under the bar), a later one +5 (over it).
  await page.getByRole("tab", { name: "+/-", exact: true }).click();
  // (polled: the bars grow to their new heights from the last stat's).
  await expect.poll(async () => {
    const minus = await barParts(chartBar(page, 0));
    return { text: minus.text, under: minus.label > minus.bar };
  }).toEqual({ text: "-10", under: true });
  await expect.poll(async () => {
    const plus = await barParts(chartBar(page, 15));
    return { text: plus.text, over: plus.label < plus.bar };
  }).toEqual({ text: "+5", over: true });
  await page.getByRole("tab", { name: "PTS", exact: true }).click();


});

test("the Games tab with a few games: no Phase strip, a dash without attempts, no match for the filter, and show all", async ({ page }) => {
  test.setTimeout(120_000);
  const player = await veteranPlayer(page);

  // Three games, all lost, the first without a field-goal attempt: no Phase strip, and "Wins" matches nothing.
  const few = await logFor(page, player, { count: 3, lossEvery: 1 });
  Object.assign(few.games[0], { fieldGoalsAttempted2: "0", fieldGoalsMade2: "0", fieldGoalsAttempted3: "0", fieldGoalsMade3: "0" });
  // A season without advanced numbers.
  for (const game of few.games) game.advanced = null;
  await mockLog(page, few);
  await openTab(page, player.href, "Games");
  await expect(page.getByRole("heading", { name: "How each game went" })).toBeVisible({ timeout: 60_000 });

  // A few games fill the chart's width at 1280px rather than leaving it empty.
  const fill = await page.locator("#player-games-bars").evaluate((el) => ({ box: el.clientWidth, list: el.querySelector("ul").getBoundingClientRect().width }));
  expect(fill.list).toBeGreaterThan(fill.box - 2);
  // FG% without an attempt: a dash and no bar.
  await page.getByRole("tab", { name: "FG%", exact: true }).click();
  expect(await barParts(chartBar(page, 0))).toMatchObject({ text: "—", hasBar: false });
  expect((await barParts(chartBar(page, 1))).hasBar).toBe(true);

  await page.setViewportSize({ width: 320, height: HEIGHT });
  await expect(page.getByRole("tablist", { name: "Phase" })).toHaveCount(0);
  // Without advanced numbers there is no Basic / Advanced switch.
  await expect(page.getByRole("tablist", { name: "Box score numbers" })).toHaveCount(0);
  // No wins: the split's Wins row is all dashes.
  const wins = page.getByRole("region", { name: "Splits, per game" }).locator("tbody tr").filter({ hasText: "Wins" });
  await expect(wins.locator("td").nth(1)).toHaveText("0");
  await expect(wins.locator("td").nth(2)).toHaveText("—");
  await page.getByRole("tab", { name: "Wins", exact: true }).click();
  await expect(page.getByText("No games match this filter.")).toBeVisible();

  // A long log: "Show all" and "Show fewer".
  await mockLog(page, await logFor(page, player, { count: 40 }));
  await openTab(page, player.href, "Games");
  await expect(page.getByRole("button", { name: /^Show all/ })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: /^Show all/ }).click();
  await expect(page.getByRole("button", { name: "Show fewer" })).toBeVisible();


});

// ---- The Shooting tab ----

// The Shooting tab sets the player's shots against one other player of his position. It picks him from the position's shot
// counts, then loads his shots only. The whole position's shots (compact rows) are loaded when that is chosen.
const SUMMARY_URL = (url) => /\/api\/seasons\/[^/]+\/shots\/summary$/.test(url.pathname);
const PLAYER_SHOTS_URL = (url) => /\/api\/seasons\/[^/]+\/players\/[^/]+\/shots$/.test(url.pathname);
const POSITION_SHOTS_URL = (url) => /\/api\/seasons\/[^/]+\/shots$/.test(url.pathname);
const PLAYER_URL = (url) => /\/api\/seasons\/[^/]+\/players\/[^/]+$/.test(url.pathname);

// One field-goal attempt by the player; coordinates are centimetres from the hoop.
const shot = (ordinal, personCode, actionCode, coordX, coordY, overrides = {}) => ({
  shotOrdinal: ordinal,
  clubCode: "AAA",
  personCode,
  playerName: "ONE, AL",
  actionCode,
  points: actionCode.startsWith("3") ? 3 : 2,
  coordX,
  coordY,
  fastbreak: false,
  secondChance: false,
  pointsOffTurnover: false,
  minute: 3,
  markerTime: "07:00",
  pointsA: null,
  pointsB: null,
  ...overrides,
});

// Seven spots, two of them made twos (one at the rim, 2 paint points) and three of them threes (two made).
const SPOTS = [[0, 50, "2FGM"], [200, 300, "2FGA"], [-500, 480, "3FGM"], [100, 700, "3FGA"], [-400, 100, "2FGA"], [350, 350, "2FGM"], [650, 150, "3FGM"]];

// The player's attempts in every quarter and an overtime: 2PT 10-20 and 3PT 10-15.
function shotsFor(personCode, { located = true } = {}) {
  const rows = [];
  let ordinal = 1;
  for (const minute of [3, 15, 25, 35, 45]) {
    for (const [index, [x, y, action]] of SPOTS.entries()) {
      rows.push(shot(ordinal++, personCode, action, located ? x : null, located ? y : null, { minute, fastbreak: index === 0, secondChance: index === 5 }));
    }
  }
  return { shots: rows };
}

// The position's shooters, each with his attempts [coordX, coordY, actionCode, minute]:
// - the player himself, one attempt, left out of the other side;
// - P2 ("Pat Two", 2 games): his spots in three quarters, 2PT 6-12 and 3PT 6-9, 6 paint points. His profile, so the
//   suggested one;
// - P3 ("Sam Three", 4 games): 15 missed threes from one spot, so fewer attempts than P2.
const FIELD = (personCode) => [
  { personCode, name: "One, Al", club: "AAA", games: 3, attempts: [[0, 50, "2FGM", 3]] },
  { personCode: "P2", name: "Two, Pat", club: "BBB", games: 2, attempts: [3, 15, 25].flatMap((minute) => SPOTS.map((spot) => [...spot, minute])) },
  { personCode: "P3", name: "Three, Sam", club: "CCC", games: 4, attempts: Array.from({ length: 15 }, () => [-500, 480, "3FGA", 15]) },
];

const summaryOf = (field) => ({
  players: field.map(({ attempts, ...shooter }) => {
    const zones = SHOT_ZONES.map(() => 0);
    for (const [coordX, coordY, actionCode] of attempts) zones[SHOT_ZONES.indexOf(shotZone({ coordX, coordY, actionCode }))] += 1;
    return { ...shooter, attempts: attempts.length, zones };
  }),
});
const poolOf = (field) => ({
  players: field.map(({ personCode, name, club, games }) => ({ personCode, name, club, games })),
  shots: field.flatMap(({ personCode, attempts }) => attempts.map(([x, y, action, minute]) => [x, y, action, minute, 0, personCode])),
});
const shotsOf = ({ personCode, attempts }) => ({
  shots: attempts.map(([x, y, action, minute], index) => shot(index + 1, personCode, action, x, y, { minute })),
});

// Answers the tab's four kinds of request and returns the list of those made: "own", "summary", "pool" or a rival's code.
// `rivals` replaces the answer to a rival's request with a function of the route.
async function mockShooting(page, player, { own, field, rivals = {} }) {
  const requests = [];
  await page.route(PLAYER_SHOTS_URL, (route) => {
    const personCode = new URL(route.request().url()).pathname.split("/").at(-2);
    if (personCode === player.personKey) return route.fulfill({ json: own });
    const answer = () => route.fulfill({ json: shotsOf(field.find((shooter) => shooter.personCode === personCode)) });
    return rivals[personCode] ? rivals[personCode](route, answer) : answer();
  });
  await page.route(SUMMARY_URL, (route) => route.fulfill({ json: summaryOf(field) }));
  await page.route(POSITION_SHOTS_URL, (route) => route.fulfill({ json: poolOf(field) }));
  // The answered ones: in development Strict Mode's first mount starts and aborts each of these.
  page.on("requestfinished", (request) => {
    const url = new URL(request.url());
    const personCode = url.pathname.split("/").at(-2);
    if (PLAYER_SHOTS_URL(url)) requests.push(personCode === player.personKey ? "own" : personCode);
    else if (SUMMARY_URL(url)) requests.push("summary");
    else if (POSITION_SHOTS_URL(url)) requests.push("pool");
  });
  return requests;
}

async function openShooting(page, player, { field = FIELD(player.personKey), rivals } = {}) {
  await mockLog(page, await logFor(page, player, { count: 3 }));
  const requests = await mockShooting(page, player, { own: shotsFor(player.personKey), field, rivals });
  await openTab(page, player.href, "Shooting");
  return requests;
}

const title = (page, against = /\S/) => page.getByRole("heading", { name: new RegExp(` against ${against.source}`) });
const picker = (page) => page.getByRole("combobox", { name: /^Compare with a/ });
// The picker's choices (the page's season and phase selects have options of their own).
const choices = (page) => page.getByRole("listbox", { name: /^Compare with a/ }).getByRole("option");
// One figure over a side's court: 0 is the player, 1 whoever he is set against.
const figure = (page, side, label) => page.locator(".team-court").nth(side).locator("dl > div").filter({ hasText: new RegExp(`^${label}`) });

test("the Shooting tab is the studio, the player against the closest player of his position", async ({ page }) => {
  test.setTimeout(120_000);
  const player = await veteranPlayer(page);
  const summaryRequests = [];
  page.on("request", (request) => {
    if (SUMMARY_URL(new URL(request.url()))) summaryRequests.push(new URL(request.url()));
  });
  const requests = await openShooting(page, player);

  // The closest profile is picked first: P2, his shots against P2's, with P2's paint points per game (6 over 2 games).
  await expect(title(page, /Two/)).toBeVisible({ timeout: 60_000 });
  expect(summaryRequests.at(-1).searchParams.get("phase")).toBeTruthy();
  await expect(picker(page)).toHaveValue("Pat Two");
  await expect(figure(page, 0, "2PT")).toContainText("50.0%10-20");
  await expect(figure(page, 0, "3PT")).toContainText("66.7%10-15");
  await expect(figure(page, 1, "2PT")).toContainText("50.0%6-12");
  await expect(figure(page, 1, "3PT")).toContainText("66.7%6-9");
  await expect(figure(page, 1, "Paint pts/game")).toContainText("3.0");
  // Only the two players' shots are loaded, not the position's.
  await expect.poll(() => [...requests].sort()).toEqual(["P2", "own", "summary"]);
  // The shots come without free throws, so there is no figure for them.
  await expect(figure(page, 0, "FT")).toHaveCount(0);
  await expect(page.getByText(/per game: \S+ 3 games, Two 2 games\./)).toBeVisible();

  // The list: the whole position first, then the players by attempts, the suggested one tagged, his own name left out.
  await picker(page).click();
  const options = choices(page);
  await expect(options).toHaveCount(3);
  await expect(options.nth(0)).toContainText(/^All (guards|forwards|centers|players)/);
  await expect(options.nth(1)).toContainText("Pat Two");
  await expect(options.nth(1)).toContainText("Most similar");
  await expect(options.nth(2)).toContainText("Sam Three");
  await expect(options.nth(2)).toContainText("CCC · 15 shots · 4 games");

  // Escape keeps the choice and closes the list.
  await picker(page).press("Escape");
  await expect(picker(page)).toHaveValue("Pat Two");
  await expect(options).toHaveCount(0);

  // Searching narrows the list, and Enter chooses. The view and the period stay as they were.
  await page.getByRole("tab", { name: "Shot map" }).click();
  await page.getByRole("group", { name: "Period" }).getByRole("button", { name: "Q2" }).click();
  await picker(page).fill("thr");
  await expect(options).toHaveCount(1);
  await picker(page).press("Enter");
  await expect(title(page, /Three/)).toBeVisible();
  await expect(picker(page)).toHaveValue("Sam Three");
  await expect(figure(page, 1, "3PT")).toContainText("0.0%0-15");
  await expect(figure(page, 0, "2PT")).toContainText("50.0%2-4");
  await expect(page.getByRole("tab", { name: "Shot map" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "All periods" }).click();
  await expect.poll(() => requests.slice(3)).toEqual(["P3"]);

  // The whole position, pooled, without his own shot.
  await picker(page).click();
  await options.nth(0).click();
  await expect(title(page, /every/)).toBeVisible();
  await expect(figure(page, 1, "3PT")).toContainText("25.0%6-24");
  await expect(page.getByText(/pooled \(2 players\)/)).toBeVisible();
  await expect(page.getByText(/6 player games\./)).toBeVisible();
  await expect.poll(() => requests.slice(4)).toEqual(["pool"]);

  // Back to a player already loaded: no new request.
  await picker(page).click();
  await options.nth(1).click();
  await expect(figure(page, 1, "3PT")).toContainText("66.7%6-9");
  expect(requests).toHaveLength(5);

  // No player filter and no player table: each side is one player, or a whole position.
  await expect(page.locator("option", { hasText: "All players" })).toHaveCount(0);
  await expect(page.getByText("Each player's shooting")).toHaveCount(0);

});

test("a player without a position is set against every player", async ({ page }) => {
  test.setTimeout(120_000);
  const player = await veteranPlayer(page);
  await page.route(PLAYER_URL, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.player.positionName = null;
    await route.fulfill({ response, json });
  });
  const positions = [];
  page.on("requestfinished", (request) => {
    const url = new URL(request.url());
    if (SUMMARY_URL(url) || POSITION_SHOTS_URL(url)) positions.push(url.searchParams.get("position"));
  });
  await openShooting(page, player);
  await expect(page.getByRole("combobox", { name: "Compare with a player" })).toBeVisible({ timeout: 60_000 });
  await picker(page).click();
  await expect(choices(page).nth(0)).toContainText(/^All players/);
  await choices(page).nth(0).click();
  await expect(figure(page, 1, "3PT")).toContainText("25.0%6-24");
  await expect.poll(() => positions).toEqual([null, null]);
});

test("a slow or failed comparison leaves the player's court and the picker working", async ({ page }) => {
  test.setTimeout(120_000);
  // After veteranPlayer, which sets a desktop width.
  const player = await veteranPlayer(page);
  await page.setViewportSize({ width: 390, height: HEIGHT });
  let releaseP2;
  const p2Held = new Promise((resolve) => {
    releaseP2 = resolve;
  });
  let p3Fails = true;
  await openShooting(page, player, {
    rivals: {
      P2: async (route, answer) => {
        await p2Held;
        await answer();
      },
      P3: (route, answer) => (p3Fails ? route.fulfill({ status: 500, json: {} }) : answer()),
    },
  });

  expect(await page.evaluate(() => window.innerWidth)).toBe(390);
  // The suggested player's shots are still on their way: his figures are not zeros, and the player's own are there.
  await expect(page.getByText("Loading Two's shots")).toBeVisible({ timeout: 60_000 });
  await expect(figure(page, 0, "2PT")).toContainText("50.0%10-20");
  await expect(figure(page, 1, "2PT")).toContainText("—Loading");
  const contexts = page.locator("section", { has: page.getByRole("heading", { name: "Scoring by play context" }) }).last();
  await expect(contexts.locator("tbody tr").first().locator("td").nth(2)).toHaveText("—");

  // Another player is chosen meanwhile, which aborts the first request, and his own fails (after the client's three retries).
  const dropped = page.waitForEvent("requestfailed", (request) => request.url().includes("/players/P2/shots"));
  await picker(page).click();
  await choices(page).filter({ hasText: "Sam Three" }).click();
  expect((await dropped).failure().errorText).toBe("net::ERR_ABORTED");
  await expect(page.getByText("Could not load Three's shots.")).toBeVisible({ timeout: 30_000 });
  await expect(figure(page, 1, "3PT")).toContainText("—Unavailable");

  // The first answer, ready at last, does not show under the second player's name.
  releaseP2();
  await expect(page.getByText("Could not load Three's shots.")).toBeVisible();
  await expect(figure(page, 1, "3PT")).toContainText("—Unavailable");

  // Retry loads his, and the first player is still a choice away.
  p3Fails = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(figure(page, 1, "3PT")).toContainText("0.0%0-15");
  await picker(page).click();
  await choices(page).filter({ hasText: "Pat Two" }).click();
  await expect(figure(page, 1, "3PT")).toContainText("66.7%6-9");
});

test("an overtime only the last rival played stays chosen, visible and possible to undo", async ({ page }) => {
  test.setTimeout(120_000);
  const player = await veteranPlayer(page);
  await page.setViewportSize({ width: 390, height: HEIGHT });
  const [himself, two, three] = FIELD(player.personKey);
  // Minute 50 is the second overtime, which neither the player nor P2 played.
  const overtime = { ...three, attempts: [...three.attempts, [-500, 480, "3FGM", 50]] };
  let releaseP2;
  const p2Held = new Promise((resolve) => {
    releaseP2 = resolve;
  });
  await openShooting(page, player, {
    field: [himself, two, overtime],
    rivals: {
      P2: async (route, answer) => {
        await p2Held;
        await answer();
      },
    },
  });
  const period = page.getByRole("combobox", { name: "Period" });
  await expect(page.getByText("Loading Two's shots")).toBeVisible({ timeout: 60_000 });
  await picker(page).click();
  await choices(page).filter({ hasText: "Sam Three" }).click();
  await period.selectOption("OT2");
  await expect(figure(page, 1, "3PT")).toContainText("100.0%1-1");

  // Back to P2, whose shots are still loading and then have no second overtime: the control still says OT2.
  await picker(page).click();
  await choices(page).filter({ hasText: "Pat Two" }).click();
  await expect(page.getByText("Loading Two's shots")).toBeVisible();
  await expect(period.locator("option:checked")).toHaveText("OT2");
  releaseP2();
  await expect(page.getByText("No attempts match these filters.").first()).toBeVisible();
  await expect(period.locator("option:checked")).toHaveText("OT2");
  await period.selectOption("All periods");
  await expect(figure(page, 0, "3PT")).toContainText("66.7%10-15");
  await expect(figure(page, 1, "3PT")).toContainText("66.7%6-9");
});

test("a position loaded earlier is not unpacked again until it is chosen again", async ({ page }) => {
  test.setTimeout(120_000);
  // Counts the passes over the position's compact rows, which no request shows: they stay in the client's cache.
  await page.addInitScript(() => {
    const map = Array.prototype.map;
    window.poolPasses = 0;
    Array.prototype.map = function counted(...args) {
      if (Array.isArray(this[0]) && this[0].length === 6 && this[0][2] === "2FGM") window.poolPasses += 1;
      return map.apply(this, args);
    };
  });
  const passes = () => page.evaluate(() => window.poolPasses);
  const player = await veteranPlayer(page);
  const requests = await openShooting(page, player);
  await expect(picker(page)).toHaveValue("Pat Two", { timeout: 60_000 });
  expect(await passes()).toBe(0);
  const chooseAll = async () => {
    await picker(page).click();
    await choices(page).nth(0).click();
    await expect(figure(page, 1, "3PT")).toContainText("25.0%6-24");
  };
  await chooseAll();
  const first = await passes();
  expect(first).toBeGreaterThan(0);

  await page.getByRole("tab", { name: "Overview", exact: true }).click();
  await page.getByRole("tab", { name: "Shooting", exact: true }).click();
  await expect(picker(page)).toHaveValue("Pat Two");
  await expect(figure(page, 1, "3PT")).toContainText("66.7%6-9");
  expect(await passes()).toBe(first);
  await chooseAll();
  expect(await passes()).toBeGreaterThan(first);
  expect(requests.filter((request) => request === "pool")).toHaveLength(1);
});

test("with nobody over 20 attempts one is still suggested, and with nobody else no position shots are loaded", async ({ page }) => {
  test.setTimeout(120_000);
  const player = await veteranPlayer(page);
  const [himself, , three] = FIELD(player.personKey);
  await openShooting(page, player, { field: [himself, three] });
  await expect(picker(page)).toHaveValue("Sam Three", { timeout: 60_000 });
  await expect(figure(page, 1, "3PT")).toContainText("0.0%0-15");

  await page.unrouteAll();
  const requests = await openShooting(page, player, { field: [himself] });
  await expect(title(page, /every/)).toBeVisible({ timeout: 60_000 });
  await expect(figure(page, 0, "2PT")).toContainText("50.0%10-20");
  await expect(page.getByText("No shot data recorded for this side.")).toBeVisible();
  // Choosing the whole position, which is nobody, asks for nothing either.
  await picker(page).click();
  await choices(page).nth(0).click();
  await expect(page.getByText(/pooled \(0 players\)/)).toBeVisible();
  expect([...requests].sort()).toEqual(["own", "summary"]);
});
