import { test, expect } from "@playwright/test";

// Mocked records: what the page does with the API's answers. The API itself is records-api.spec.js.
const ROWS = {
  player: [
    { seasonCode: "2026", personKey: "p3", playerName: "Three, Cal", clubName: "Club C", clubTvCodes: "CCC", playerImageUrl: "/logo-header.png", clubImageUrl: "/favicon-32x32.png", numericValue: 820 },
    { seasonCode: "2025", personKey: "p2", playerName: "Two, Ben", clubName: "Club B", clubTvCodes: "BBB", playerImageUrl: "/logo-header.png", clubImageUrl: "/favicon-32x32.png", numericValue: 780 },
    { seasonCode: "2024", personKey: "p1", playerName: "One, Al", clubName: "Club A", clubTvCodes: "AAA", playerImageUrl: null, clubImageUrl: null, numericValue: 700 },
    { seasonCode: "2025", personKey: "p4", playerName: "Four, Dee", clubName: "Club D", clubTvCodes: "DDD", playerImageUrl: null, clubImageUrl: null, numericValue: 650 },
  ],
  game: [{ seasonCode: "2025", gameCode: 42, personKey: "p2", playerName: "Game Player", clubName: "Club", playerImageUrl: null, clubImageUrl: null, numericValue: 35, scheduledAt: "2025-01-15T19:00:00.000Z" }],
  team: [{ seasonCode: "2025", clubCode: "OLY", clubName: "Olympiacos", clubTvCode: "OLY", clubImageUrl: "/logo-header.png", numericValue: 2400 }],
  teamgame: [
    {
      seasonCode: "2025",
      gameCode: 77,
      clubCode: "MAD",
      clubName: "Real Madrid",
      clubTvCode: "RMB",
      clubImageUrl: "/logo-header.png",
      opponentClubCode: "BAR",
      opponentName: "FC Barcelona",
      opponentTvCode: "BAR",
      scheduledAt: "2025-03-02T19:00:00.000Z",
      numericValue: 134,
    },
  ],
};
// The best of each season and the progression the API sends with the rows. The player lists open with a 2005 season that is not among the rows,
// as an early season that never reaches the best 50 does; the other families send their rows as both.
const OLD = { seasonCode: "2005", personKey: "p0", playerName: "Zero, Old", clubName: "Club Z", clubTvCodes: "ZZZ", playerImageUrl: null, clubImageUrl: null, numericValue: 400 };
const PLAYER_LISTS = [OLD, ROWS.player[2], ROWS.player[1], ROWS.player[0]];
const LISTS = { player: { bySeason: PLAYER_LISTS, progression: PLAYER_LISTS } };
const ROUTES = { "player-seasons": "player", "single-games": "game", "team-seasons": "team", "team-games": "teamgame" };
const ADVANCED = ["per", "winShares", "gameScore", "offensiveRating", "netRating"];
const MIN_GAMES = { "player-seasons": ["per", "winShares"], "team-seasons": ["offensiveRating", "netRating"] };

// Team-season answers for one metric each, with their own format and direction: defensive rating ranks from the lowest, turnover % is a
// stored fraction, net rating carries a sign. Their best of each season and progression run oldest first.
const club = (seasonCode, clubCode, clubName, numericValue) => ({ seasonCode, clubCode, clubName, clubTvCode: clubCode, clubImageUrl: null, numericValue });
const TEAM_METRICS = {
  defensiveRating: {
    label: "Defensive rating",
    format: "decimal",
    lowerIsBetter: true,
    minGames: 23,
    records: [club("2025", "OLY", "Olympiacos", 90.5), club("2024", "MAD", "Real Madrid", 92.1), club("2023", "BAR", "FC Barcelona", 95)],
  },
  turnoverPct: { label: "Turnover %", format: "percent", lowerIsBetter: true, minGames: 23, records: [club("2025", "OLY", "Olympiacos", 0.1152)] },
  netRating: { label: "Net rating", format: "signed", lowerIsBetter: false, minGames: 23, records: [club("2025", "OLY", "Olympiacos", 21.53)] },
};
// A player-season rate with a minimum of minutes and shots beyond games, and Win Shares / 40 with three decimals.
const player = (seasonCode, personKey, playerName, numericValue) => ({ seasonCode, personKey, playerName, clubName: "Club A", clubTvCodes: "AAA", playerImageUrl: null, clubImageUrl: null, numericValue });
const PLAYER_METRICS = {
  trueShootingPct: {
    label: "True shooting %",
    format: "percent",
    lowerIsBetter: false,
    minGames: 23,
    volume: "10+ minutes and 5+ field goal attempts a game",
    records: [player("2000", "p9", "DJORDJEVIC, SASA", 0.7766)],
  },
  winSharesPer40: { label: "Win Shares / 40", format: "decimal3", lowerIsBetter: false, minGames: 23, volume: "10+ minutes a game", records: [player("2011", "p8", "KIRILENKO, ANDREI", 0.3506)] },
};

// The record book of the mocked rows: for every kind, the six headline metrics each with the kind's first two rows.
const BOOK_METRICS = [
  ["pointsScored", "Points"],
  ["totalRebounds", "Rebounds"],
  ["assists", "Assists"],
  ["steals", "Steals"],
  ["blocks", "Blocks"],
  ["pir", "PIR"],
];
const recordBook = (data) => ({
  sections: Object.entries(ROUTES).map(([kind, family]) => ({
    kind,
    cards: BOOK_METRICS.map(([metric, label]) => ({ metric, label, format: "count", lowerIsBetter: false, records: data[family].slice(0, 2) })),
  })),
});

// Mocks the seasons and the four record routes. `rows` replaces a family's rows; `delay` holds back the answer for a metric for that many
// milliseconds; `fail` makes the record routes answer 500. An answer says its group, and its minimum number of games for the ratings that have one.
async function mockApi(page, { rows = {}, delay = {}, fail = false } = {}) {
  const data = { ...ROWS, ...rows };
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const match = /\/records\/([a-z-]+)$/.exec(url.pathname);
    if (url.pathname === "/api/seasons") return route.fulfill({ json: { seasons: [{ seasonCode: "2026", name: "2025-26" }] } });
    if (match?.[1] === "book") return fail ? route.fulfill({ status: 500, json: {} }) : route.fulfill({ json: recordBook(data) });
    if (!match || !ROUTES[match[1]]) return route.fulfill({ status: 404, json: {} });
    if (fail) return route.fulfill({ status: 500, json: {} });
    const metric = url.searchParams.get("metric");
    const wait = delay[metric];
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    const family = ROUTES[match[1]];
    const ownMetric = (family === "team" ? TEAM_METRICS : family === "player" ? PLAYER_METRICS : {})[metric];
    if (ownMetric) {
      const oldestFirst = ownMetric.records.slice().sort((a, b) => a.seasonCode.localeCompare(b.seasonCode));
      return route.fulfill({ json: { volume: null, ...ownMetric, metric, group: "advanced", per: "total", bySeason: oldestFirst, progression: oldestFirst } });
    }
    const lists = family in rows || !LISTS[family] ? { bySeason: data[family], progression: data[family] } : LISTS[family];
    // Per game: the same rows over 30 games, so the values have decimals; a player or club needs two thirds of the season's regular-season games (23 of 34).
    if (url.searchParams.get("per") === "game") {
      const perGame = (list) => list.map((row) => ({ ...row, minGames: 26, numericValue: row.numericValue / 30 }));
      const json = { label: "Points per game", metric, group: "traditional", per: "game", minGames: 23, format: "decimal", lowerIsBetter: false, volume: null };
      return route.fulfill({ json: { ...json, records: perGame(data[family]), bySeason: perGame(lists.bySeason), progression: perGame(lists.progression) } });
    }
    const minGames = MIN_GAMES[match[1]]?.includes(metric) ? 20 : null;
    const group = ADVANCED.includes(metric) ? "advanced" : "traditional";
    const format = group === "advanced" ? "decimal" : "count";
    return route.fulfill({ json: { label: "Points", metric, group, per: "total", minGames, format, lowerIsBetter: false, volume: null, records: data[family], ...lists } });
  });
}

// The detail view of the default record; the bare records address is the record book.
const DETAIL = "/2026/records?type=player&metric=pointsScored";
const tab = (page, name) => page.getByRole("tab", { name, exact: true });
// The metric is one select, its metrics in a Traditional and an Advanced section.
const metricSelect = (page) => page.getByRole("combobox", { name: "Metric" });
const chooseMetric = (page, label) => metricSelect(page).selectOption({ label });
const expectMetric = (page, label) => expect(metricSelect(page).locator("option:checked")).toHaveText(label);
const perChoice = (page) => page.getByRole("group", { name: "Totals or per game" });

test("shows team-game records: the club, its opponent, the date and the game", async ({ page }) => {
  await mockApi(page);
  await page.goto("/2026/records?type=teamgame");
  await expect(page.getByText("The best single games by one club.")).toBeVisible();
  const podium = page.locator("ol").first().locator("> li");
  await expect(podium.first()).toContainText("Real Madrid");
  await expect(podium.first()).toContainText("vs FC Barcelona");
  // A game's day, with its season on hover.
  await expect(podium.first().locator('[title="2025-26"]')).toHaveText(/2025/);
  await expect(podium.first().getByRole("link", { name: "Real Madrid" })).toHaveAttribute("href", "/2025/teams/real-madrid-mad");
  await expect(podium.first().getByRole("link", { name: "Game", exact: true })).toHaveAttribute("href", "/2025/games/77");
  await expect(podium.first().locator("img[src='/logo-header.png']")).toBeVisible();
  // The table has the same club, opponent and game link, the link beside the season.
  const row = page.locator("#records-top > li").first();
  await expect(row).toContainText("vs FC Barcelona");
  await expect(row.getByRole("link", { name: "Game", exact: true })).toHaveAttribute("href", "/2025/games/77");
});

test("the podium, the timeline and the Top 50 read from the rows, with the pictures the rows carry", async ({ page }) => {
  await mockApi(page);
  await page.goto(DETAIL);

  // The podium: the top three, the names written "First Last", the value, the season, a link to the player in that season's address, and the
  // headshot and the club's crest where the row has them.
  const podium = page.locator("ol").first().locator("> li");
  await expect(podium).toHaveCount(3);
  await expect(podium.nth(0)).toContainText("Cal Three");
  await expect(podium.nth(0)).toContainText("820");
  await expect(podium.nth(0)).toContainText("2026-27");
  await expect(podium.nth(1)).toContainText("Ben Two");
  await expect(podium.nth(2)).toContainText("Al One");
  await expect(page.getByRole("link", { name: "Cal Three" }).first()).toHaveAttribute("href", "/2026/players/cal-three-p3");
  await expect(podium.nth(0).locator("img[src='/logo-header.png']")).toBeVisible();
  await expect(podium.nth(0).locator("img[src='/favicon-32x32.png']")).toBeVisible();
  // A row without pictures shows none, and nothing breaks.
  await expect(podium.nth(2).locator("img")).toHaveCount(0);
  // Under the podium, the record's facts: its lead, the record it took over, how long it has stood and how often the record has been set.
  const facts = page.locator("section", { has: page.getByRole("heading", { name: "Podium" }) }).locator("dl");
  await expect(facts.locator("dt")).toHaveText(["Lead over 2nd", "Previous record", "Standing", "Times set"]);
  await expect(facts.locator("dd")).toHaveText(["+40 over Ben Two, 2025-26", "780, Ben Two, 2025-26", "1 season, since 2026-27", "4 since 2005-06"]);

  // The timeline: one panel in place of the progression and best-in-each-season panels. It reads the API's lists, so it opens with the 2005
  // season that is not among the best 50; the summary and the chart's name give the record that stands.
  await expect(page.getByRole("heading", { name: "Record progression" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Best in each season" })).toHaveCount(0);
  const timeline = page.locator("section", { has: page.getByRole("heading", { name: "Best of each season" }) });
  await expect(timeline.getByText("Record: 820, Cal Three, 2026-27. Set 4 times since 2005-06.")).toBeVisible();
  await expect(timeline.getByRole("img", { name: "Points: the best of each season from 2005-06 to 2026-27. Record 820 by Cal Three, 2026-27." })).toBeVisible();

  // Every season under the disclosure, closed at first: oldest first, each record-setting season with its gain, the overall record marked once.
  const best = timeline.locator("details li");
  await expect(best.first()).toBeHidden();
  await timeline.getByText("Show every season (4)").click();
  await expect(best).toHaveCount(4);
  await expect(best.nth(0)).toContainText("2005-06");
  await expect(best.nth(0)).toContainText("Old Zero");
  await expect(best.nth(0)).toContainText("First record");
  await expect(best.nth(1)).toContainText("Al One");
  await expect(best.nth(1)).toContainText("New record +300");
  await expect(best.nth(2)).toContainText("Ben Two");
  await expect(best.nth(2)).toContainText("New record +80");
  await expect(best.nth(3)).toContainText("New record +40");
  await expect(best.nth(3)).toContainText("Record");
  await expect(best.getByText("Record", { exact: true })).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Old Zero" })).toHaveAttribute("href", "/2005/players/old-zero-p0");

  // The Top 50: the four rows, in rank order, with the pictures on the rows that have them; the 2005 season is not among them.
  const rows = page.locator("#records-top > li");
  await expect(rows).toHaveCount(4);
  await expect(page.locator("#records-top")).not.toContainText("Old Zero");
  await expect(rows.nth(3)).toContainText("Dee Four");
  await expect(rows.nth(0).locator("img")).toHaveCount(2);
  await expect(rows.nth(3).locator("img")).toHaveCount(0);
});

// Thirty player-season rows by twenty players, all from 2026: the first ten players have two rows each.
const MANY = Array.from({ length: 30 }, (_, index) => ({
  ...ROWS.player[3],
  seasonCode: "2026",
  personKey: `m${index % 20}`,
  playerName: `Name${index % 20}, Player`,
  numericValue: 900 - index,
}));

test("One per player keeps each player's best row, ranked from 1, and stays on across metrics; the most entries line names the repeats", async ({ page }) => {
  await mockApi(page, { rows: { player: MANY } });
  await page.goto(DETAIL);
  const board = page.locator("section", { has: page.getByRole("heading", { name: /^Top 50/ }) });
  // The three players who appear most, each linked, in the order they first appear.
  await expect(board.getByText(/^Most entries:/)).toHaveText("Most entries: Player Name0 2 · Player Name1 2 · Player Name2 2");
  await expect(board.getByText(/^Most entries:/).getByRole("link", { name: "Player Name0" })).toHaveAttribute("href", "/2026/players/player-name0-m0");
  const toggle = page.getByRole("checkbox", { name: "One per player" });
  await toggle.check();
  await expect(page.getByRole("heading", { name: "Top 50 · 20 players" })).toBeVisible();
  const rows = page.locator("#records-top > li");
  await expect(rows).toHaveCount(20);
  await expect(rows.nth(10)).toContainText("Player Name10");
  await expect(rows.nth(10).locator("> span").first()).toHaveText("11");
  await expect(board.getByText(/^Most entries:/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Show all/ })).toHaveCount(0);
  // A club record names its switch for clubs; the choice is still on.
  await tab(page, "Team seasons").click();
  await expect(page.getByRole("checkbox", { name: "One per club" })).toBeChecked();
  await tab(page, "Player seasons").click();
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(rows).toHaveCount(25);
});

test("records set in the season being viewed carry its badge in the podium and the Top 50", async ({ page }) => {
  await mockApi(page);
  await page.goto(DETAIL);
  const podium = page.locator("ol").first().locator("> li");
  await expect(podium.nth(0).getByText("New in 2026-27")).toBeVisible();
  await expect(podium.nth(1).getByText(/^New in/)).toHaveCount(0);
  const rows = page.locator("#records-top > li");
  await expect(rows.nth(0).getByText("New in 2026-27")).toBeVisible();
  await expect(rows.nth(1).getByText(/^New in/)).toHaveCount(0);
});

test("the record type and the metric are always in the address, and Back steps through the choices", async ({ page }) => {
  await mockApi(page);
  await page.goto(DETAIL);
  await expect(tab(page, "Player seasons")).toHaveAttribute("aria-selected", "true");

  await tab(page, "Team games").click();
  await expect(page).toHaveURL(/[?&]type=teamgame(&|$)/);
  await chooseMetric(page, "Offensive rating");
  await expect(page).toHaveURL(/metric=offensiveRating/);
  await tab(page, "Player seasons").click();
  await expect(page).toHaveURL(/[?&]type=player(&|$)/);
  await expect(page).toHaveURL(/[?&]metric=offensiveRating|[?&]metric=pointsScored/);
  // An address naming only a metric opens its detail view with the default type.
  await page.goto("/2026/records?metric=assists");
  await expect(tab(page, "Player seasons")).toHaveAttribute("aria-selected", "true");
  await expectMetric(page, "Assists");
  await chooseMetric(page, "Rebounds");
  await expect(page).toHaveURL(/type=player/);
  await expect(page).toHaveURL(/metric=totalRebounds/);
  await page.goto(DETAIL);
  await tab(page, "Team games").click();
  await chooseMetric(page, "Offensive rating");
  await tab(page, "Player seasons").click();

  await page.goBack();
  await expect(page).toHaveURL(/type=teamgame/);
  await expectMetric(page, "Offensive rating");

  // A link opens straight on its choice; an unknown value falls back to the default, and so does a metric the type does not have.
  await page.goto("/2026/records?type=teamgame&metric=netRating");
  await expect(tab(page, "Team games")).toHaveAttribute("aria-selected", "true");
  await expectMetric(page, "Net rating");
  await page.goto("/2026/records?type=game&metric=totalRebounds");
  await expect(tab(page, "Player games")).toHaveAttribute("aria-selected", "true");
  await expectMetric(page, "Rebounds");
  await page.goto("/2026/records?type=nonsense&metric=nonsense");
  await expect(tab(page, "Player seasons")).toHaveAttribute("aria-selected", "true");
  await expectMetric(page, "Points");
  await page.goto("/2026/records?type=team&metric=per");
  await expectMetric(page, "Points");
});

test("totals or per game: offered for the season records of the traditional metrics, kept in the address and asked of the API", async ({ page }) => {
  const asked = [];
  page.on("request", (request) => {
    if (request.url().includes("/records/")) asked.push(new URL(request.url()).searchParams.get("per"));
  });
  await mockApi(page);
  await page.goto(DETAIL);
  const choice = perChoice(page);
  await expect(choice.getByRole("button", { name: "Totals" })).toHaveAttribute("aria-pressed", "true");
  await expect(choice.getByRole("button", { name: "Per game" })).toHaveAttribute("aria-pressed", "false");
  expect(asked.at(-1)).toBeNull();

  // Per game: in the address and the request, with the per-game label, one decimal and the minimum-games note.
  await choice.getByRole("button", { name: "Per game" }).click();
  await expect(choice.getByRole("button", { name: "Per game" })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/[?&]per=game\b/);
  await expect.poll(() => asked.at(-1)).toBe("game");
  await expect(page.getByText(/^Ranked by Points per game/)).toBeVisible();
  await expect(page.locator("ol").first().locator("> li").first()).toContainText("27.3");
  await expect(page.getByText("For players, the minimum is two thirds of the regular-season schedule, rounded up (23 of 34 games or 26 of 38). This includes the Top 16 in seasons that had one.")).toBeVisible();

  await page.getByText(/Show every season/).click();
  await expect(page.getByText("Min. 26 games").first()).toBeVisible();

  // Team seasons keep it, with the clubs' minimum; Player games has no per-game view, so the choice goes and so does `per`.
  await tab(page, "Team seasons").click();
  await expect(page).toHaveURL(/[?&]per=game\b/);
  await expect(page.getByText("For clubs, the minimum is two thirds of the regular-season schedule, rounded up (23 of 34 games or 26 of 38). This includes the Top 16 in seasons that had one.")).toBeVisible();
  await tab(page, "Player games").click();
  await expect(page).not.toHaveURL(/per=/);
  await expect(choice).toHaveCount(0);

  // The advanced metrics have none either: choosing one from the select drops per game, and a traditional one does not bring it back.
  await page.goto("/2026/records?type=player&metric=pointsScored&per=game");
  await expect(choice.getByRole("button", { name: "Per game" })).toHaveAttribute("aria-pressed", "true");
  await chooseMetric(page, "PER");
  await expect(page).not.toHaveURL(/per=/);
  await expect(choice).toHaveCount(0);
  await chooseMetric(page, "Assists");
  await expect(choice.getByRole("button", { name: "Totals" })).toHaveAttribute("aria-pressed", "true");
  await expect(page).not.toHaveURL(/per=/);

  // A value the page does not know reads as totals and is not sent.
  asked.length = 0;
  await page.goto("/2026/records?per=bogus");
  await expect(choice.getByRole("button", { name: "Totals" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  expect(asked.every((value) => value === null)).toBe(true);
});

test("the record book: the headline records of every type, each opening its detail view, and the way back", async ({ page }) => {
  await mockApi(page);
  await page.goto("/2026/records");
  await expect(page.getByText("The best of every loaded season. Open a record for its Top 50, its timeline and every season.")).toBeVisible();
  // The header says once who the records count.
  await expect(
    page.getByText(
      "Per-game and rate records require at least two thirds of the regular-season schedule, rounded up (23 of 34 games or 26 of 38). This includes the Top 16 in seasons that had one. Player rates also require 10+ minutes per game. Totals and single games count everyone.",
    ),
  ).toBeVisible();
  // Each type is a panel of rows; its heading carries the type's description as a tip instead of a line under it.
  for (const name of ["Player seasons", "Player games", "Team seasons", "Team games"]) await expect(page.getByRole("heading", { name: new RegExp(`^${name}`) })).toBeVisible();
  await expect(page.locator("main p", { hasText: "The highest season totals by one player." })).toHaveCount(0);
  await page.getByRole("heading", { name: /^Player seasons/ }).getByText("Player seasons").hover();
  await expect(page.getByRole("tooltip")).toHaveText("The highest season totals by one player.");
  const rows = page.locator("main ol > li");
  await expect(rows).toHaveCount(24);
  // The first row: the record, its holder, club and season, and how far it leads the row behind it and whose that is (820 against Ben Two's 780).
  await expect(rows.first()).toContainText("820");
  await expect(rows.first()).toContainText("Cal Three");
  await expect(rows.first()).toContainText("CCC");
  await expect(rows.first()).toContainText("2026-27");
  await expect(rows.first()).toContainText("+40 over Ben Two");
  await expect(rows.first().getByRole("link", { name: "Cal Three" })).toHaveAttribute("href", "/2026/players/cal-three-p3");
  // A kind with one row has no lead to tell.
  const teamSeasons = page.locator("section[aria-labelledby^=book-]", { has: page.getByRole("heading", { name: /^Team seasons/ }) }).locator("ol > li");
  await expect(teamSeasons.first()).toContainText("Olympiacos");
  await expect(teamSeasons.first()).not.toContainText("over");
  // No type strip on the book; a row opens its record's detail view, which names its type and metric, and the back link returns.
  await expect(page.getByRole("tablist", { name: "Record type" })).toHaveCount(0);
  await rows.nth(1).getByRole("link", { name: /^Rebounds/ }).click();
  await expect(page).toHaveURL(/\/2026\/records\?type=player&metric=totalRebounds$/);
  await expectMetric(page, "Rebounds");
  await page.getByRole("link", { name: /Record book/ }).first().click();
  await expect(page).toHaveURL(/\/2026\/records$/);
  await expect(rows).toHaveCount(24);
});

test("the record book's lead line: a tie, and a holder who also has the row behind", async ({ page }) => {
  const olympiacos = ROWS.team[0];
  const madrid = ROWS.teamgame[0];
  await mockApi(page, {
    rows: {
      team: [olympiacos, { ...olympiacos, seasonCode: "2024", numericValue: 2300 }],
      teamgame: [madrid, { ...madrid, gameCode: 78, clubCode: "BAR", clubName: "FC Barcelona", clubTvCode: "BAR", opponentName: "Real Madrid", opponentTvCode: "RMB" }],
    },
  });
  await page.goto("/2026/records");
  const section = (name) => page.locator("section[aria-labelledby^=book-]", { has: page.getByRole("heading", { name: new RegExp(`^${name}`) }) }).locator("ol > li");
  await expect(section("Team seasons").first()).toContainText("+100 over own 2024-25");
  // A club runner-up is its TV code, the full name on hover.
  await expect(section("Team games").first()).toContainText("Tied with BAR");
  await expect(section("Team games").first().locator('[title="FC Barcelona"]')).toBeVisible();
});

test("a lower-is-better metric ranks from the lowest and says so; percentages and margins read in their own format", async ({ page }) => {
  await mockApi(page);
  await page.goto("/2026/records?type=team&metric=defensiveRating");
  await expect(page.getByText("Lower is better.", { exact: true })).toBeVisible();
  const podium = page.locator("ol").first().locator("> li");
  await expect(podium.nth(0)).toContainText("90.5");
  await expect(podium.nth(0)).toContainText("Olympiacos");
  await expect(podium.nth(2)).toContainText("95.0");
  const timeline = page.locator("section", { has: page.getByRole("heading", { name: "Best of each season" }) });
  await expect(timeline.getByText("Record: 90.5, Olympiacos, 2025-26. Set 3 times since 2023-24. Lower is better.")).toBeVisible();
  await timeline.getByText("Show every season (3)").click();
  const seasons = timeline.locator("details li");
  await expect(seasons.nth(0)).toContainText("First record");
  await expect(seasons.nth(1)).toContainText("New record -2.9");
  await expect(seasons.nth(2)).toContainText("New record -1.6");
  // The best row of the Top 50 has the full bar, as it would for a higher-is-better metric.
  await expect(page.locator("#records-top > li").first()).toContainText("90.5");

  await page.goto("/2026/records?type=team&metric=turnoverPct");
  await expect(page.locator("ol").first().locator("> li").first()).toContainText("11.5%");
  await page.goto("/2026/records?type=team&metric=netRating");
  await expect(page.locator("ol").first().locator("> li").first()).toContainText("+21.5");
  await expect(page.getByText("Lower is better.", { exact: true })).toHaveCount(0);
});

test("a player rate says the minutes and shots it needs beyond games, and Win Shares / 40 reads with three decimals", async ({ page }) => {
  await mockApi(page);
  await page.goto("/2026/records?metric=trueShootingPct");
  await expect(
    page.getByText("For players, the minimum is two thirds of the regular-season schedule, rounded up (23 of 34 games or 26 of 38). This includes the Top 16 in seasons that had one. Also needs 10+ minutes and 5+ field goal attempts a game."),
  ).toBeVisible();
  await expect(page.locator("ol").first().locator("> li").first()).toContainText("77.7%");
  await page.goto("/2026/records?metric=winSharesPer40");
  await expect(page.getByText("For players, the minimum is two thirds of the regular-season schedule, rounded up (23 of 34 games or 26 of 38). This includes the Top 16 in seasons that had one.")).toBeVisible();
  await expect(page.getByText("Also needs 10+ minutes a game.")).toBeVisible();
  await expect(page.locator("ol").first().locator("> li").first()).toContainText("0.351");
});
