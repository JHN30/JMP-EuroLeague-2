import { test, expect } from "@playwright/test";
import { HEIGHT, findBrokenWords } from "./support/layout";

// Overview's Season highs, Most valuable and Home and away, read against the API for a finished season.
const API = "http://localhost:3000/api/seasons";
const SEASON = "2025";
const CODE = "E2025";

const get = async (page, path) => (await page.request.get(`${API}/${CODE}/${path}`)).json();

async function openOverview(page, width = 1280) {
  await page.setViewportSize({ width, height: HEIGHT });
  await page.goto(`/${SEASON}/overview`);
  await expect(page.getByRole("heading", { name: "Defining games" })).toBeVisible({ timeout: 30_000 });
}

test("Season highs show the season-best single game in each of the six leader categories and open it", async ({ page }) => {
  const { cards } = await get(page, "season-highs");
  expect(cards.map((card) => card.metric)).toEqual(["pointsScored", "totalRebounds", "assists", "steals", "blocks", "pir"]);
  await openOverview(page);
  const links = page.getByRole("group", { name: "Season highs" }).getByRole("link");
  await expect(links).toHaveCount(6);
  for (const [index, card] of cards.entries()) {
    const link = links.nth(index);
    await expect(link).toHaveAttribute("href", `/${SEASON}/games/${card.record.gameCode}`);
    await expect(link.locator(".value")).toHaveText(String(Number(card.record.value)));
    await expect(link).toContainText(`vs ${card.record.opponentTvCode}`);
  }

  // The highs are this season's own: no game of the season beats the points card.
  const book = await (await page.request.get(`${API}/${CODE}/records/single-games?metric=points`)).json();
  const seasonBest = book.bySeason.find((row) => row.seasonCode === CODE);
  expect(Number(seasonBest.value)).toBe(Number(cards[0].record.value));
});

test("Most valuable lists the top five by win shares, each opening the player", async ({ page }) => {
  const { entries } = await (await page.request.get(`${API}/${CODE}/advanced/leaders?metric=winShares&scope=all&limit=5`)).json();
  await openOverview(page);
  const rows = page.getByRole("list", { name: "Top five by win shares" }).getByRole("link");
  await expect(rows).toHaveCount(entries.length);
  for (const [index, entry] of entries.entries()) {
    await expect(rows.nth(index)).toHaveAttribute("href", new RegExp(`^/${SEASON}/players/[a-z0-9-]+-${entry.personKey.toLowerCase()}$`));
    await expect(rows.nth(index)).toContainText(Number(entry.value).toFixed(1));
  }
});

test("Home and away counts the home wins of the season's played games", async ({ page }) => {
  const games = [];
  for (let offset = 0; ; offset += 100) {
    const pageData = await get(page, `games?status=played&limit=100&offset=${offset}&order=asc`);
    games.push(...pageData.games);
    if (!pageData.pagination.hasMore) break;
  }
  const counted = games.filter(
    (game) => game.phaseCode !== "FF" && game.localScore != null && game.roadScore != null && game.localScore !== game.roadScore && game.gameStatus !== "Walkover",
  );
  const homeWins = counted.filter((game) => game.localScore > game.roadScore).length;

  await openOverview(page);
  const line = page.getByText(/^\d+ of \d+ games won at home$/);
  const [, wins, total] = (await line.textContent()).match(/(\d+) of (\d+) games/);
  expect(Number(total)).toBe(counted.length);
  expect(Number(wins)).toBe(homeWins);
});

for (const width of [320, 390, 768, 1024, 1280]) {
  test(`the new sections fit at ${width}px with nothing scrolling sideways and no names cut`, async ({ page }) => {
    await openOverview(page, width);
    const highs = page.getByRole("group", { name: "Season highs" });
    await expect(highs.getByRole("link")).toHaveCount(6);
    // The Statistical leaders' grid: two columns, three from 1024px.
    const lefts = await highs.getByRole("link").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
    expect(new Set(lefts).size).toBe(width >= 1024 ? 3 : 2);
    expect(await findBrokenWords(highs.locator(".name"))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test("from 1024px Most valuable and Home and away share a row at the same height, under the full-width season highs", async ({ page }) => {
  await openOverview(page, 1024);
  const panel = (title) => page.locator(".panel", { has: page.getByRole("heading", { name: title, exact: true }) }).first();
  await expect(panel("Most valuable").getByRole("link", { name: /WS/ })).toHaveCount(5);
  const box = (title) => panel(title).boundingBox();
  const [highs, mvp, venues] = [await box("Best single games"), await box("Most valuable"), await box("Home and away")];
  expect(mvp.y).toBeGreaterThanOrEqual(highs.y + highs.height - 1);
  expect(Math.abs(mvp.y - venues.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(mvp.height - venues.height)).toBeLessThanOrEqual(1);
  expect(venues.x).toBeGreaterThan(mvp.x + mvp.width - 1);

  await page.setViewportSize({ width: 1023, height: HEIGHT });
  await expect.poll(async () => (await box("Home and away")).y > (await box("Most valuable")).y + (await box("Most valuable")).height - 1).toBe(true);
});

// Season in numbers, the Team landscape and the Over- and under-achievers, read against the API.
const sectionNamed = (page, title) => page.locator("section", { has: page.getByRole("heading", { name: title, exact: true }) });

test("Season in numbers shows the eight Regular Season figures as rows, each beside last season with the change", async ({ page }) => {
  const teams = (await get(page, "team-stats?phase=RS")).teams;
  const games = teams.reduce((total, team) => total + Number(team.gamesPlayed), 0);
  const points = teams.reduce((total, team) => total + Number(team.own.points), 0);
  await openOverview(page);
  const group = sectionNamed(page, "Season in numbers").getByRole("group", { name: "Season in numbers" });
  // Two tables of four from 1024px, each with this season, last season and the change.
  await expect(group.getByRole("table")).toHaveCount(2);
  await expect(group.getByRole("columnheader", { name: "2024-25" })).toHaveCount(2);
  const rows = group.locator("tbody tr");
  await expect(rows.locator("th")).toHaveText([
    "Points per game", "Three-point attempt share", "Three-point %", "Free-throw rate",
    "Pace", "Offensive rating", "Decided by 5 or fewer", /^Went to overtime · \d+ games?$/,
  ]);
  await expect(rows.first().locator("td").first()).toHaveText((points / games).toFixed(1));
  for (const row of await rows.all()) {
    await expect(row.locator("td")).toHaveCount(3);
    await expect(row.locator("td").last()).toHaveText(/^([▲▼]\d+\.\d|0\.0)$/);
  }
});

test("the first season's numbers stand alone, with no comparison", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto("/2000/overview");
  const rows = sectionNamed(page, "Season in numbers").locator("tbody tr");
  await expect(rows).toHaveCount(8, { timeout: 30_000 });
  for (const row of await rows.all()) await expect(row.locator("td")).toHaveCount(1);
  await expect(sectionNamed(page, "Season in numbers").getByRole("columnheader", { name: "Change" })).toHaveCount(0);
});

test("the Team landscape and the Over- and under-achievers sit side by side at one height from 1024px", async ({ page }) => {
  const { standings } = await get(page, "advanced/standings?scope=RS");
  const luck = standings.map((row) => ({ code: row.clubCode, luck: row.wins - row.pythagoreanWins })).sort((a, b) => b.luck - a.luck);
  await openOverview(page);
  const landscape = sectionNamed(page, "Team landscape");
  const achievers = sectionNamed(page, "Over- and under-achievers");
  await expect(landscape.locator("canvas[aria-label^='Clubs by offensive and defensive rating']")).toHaveCount(1);
  const lists = achievers.getByRole("list");
  await expect(lists).toHaveCount(4);
  for (const list of await lists.all()) await expect(list.getByRole("listitem")).toHaveCount(3);
  // The luckiest club leads its list, opening its own page.
  await expect(lists.first().getByRole("link").first()).toHaveAttribute("href", new RegExp(`-${luck[0].code.toLowerCase()}$`));
  await expect(achievers).toContainText("Climbed most since 2024-25");

  const boxes = await Promise.all([landscape, achievers].map((section) => section.boundingBox()));
  expect(Math.round(boxes[0].y)).toBe(Math.round(boxes[1].y));
  expect(Math.abs(boxes[0].height - boxes[1].height)).toBeLessThan(2);
});

test("a grouped season (2012) lists five a side for luck and no movers", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto("/2012/overview");
  const achievers = sectionNamed(page, "Over- and under-achievers");
  await expect(achievers.getByRole("list")).toHaveCount(2, { timeout: 30_000 });
  for (const list of await achievers.getByRole("list").all()) await expect(list.getByRole("listitem")).toHaveCount(5);
  await expect(achievers).not.toContainText("Climbed most");
});

// Fix C: the extra defining games, the chart's views and the streaks of the season.
const tagsOf = async (page) => sectionNamedPanel(page, "Defining games").getByRole("link").locator("p.eyebrow").allTextContents();
const sectionNamedPanel = (page, title) => page.locator(".panel", { has: page.getByRole("heading", { name: title, exact: true }) });

test("Defining games adds a comeback, an upset, the most overtimes and a scorers' duel, each with its detail", async ({ page }) => {
  await openOverview(page);
  expect(await tagsOf(page)).toEqual([
    "Closest game", "Highest-scoring game", "Lowest-scoring game", "Biggest blowout",
    "Biggest comeback", "Biggest upset", "Most overtimes", "Scorers' duel",
  ]);
  const cards = sectionNamedPanel(page, "Defining games").getByRole("link");
  await expect(cards.nth(4)).toContainText(/Came back from \d+ down/);
  await expect(cards.nth(5)).toContainText(/\d+(st|nd|rd|th) beat \d+(st|nd|rd|th)/);
  await expect(cards.nth(6)).toContainText(/Overtime|Double overtime|\d overtimes/);
  await expect(cards.nth(7)).toContainText(/\S+ \d{2} · \S+ \d{2}/);
});

test("without play-by-play (2000) there is no comeback pick, and a grouped table (2012) has no upset", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  for (const [season, missing] of [["2000", "Biggest comeback"], ["2012", "Biggest upset"]]) {
    await page.goto(`/${season}/overview`);
    await expect(page.getByRole("heading", { name: "Defining games" })).toBeVisible({ timeout: 30_000 });
    await expect(sectionNamedPanel(page, "Defining games").getByRole("link").nth(3)).toBeVisible();
    expect(await tagsOf(page)).not.toContain(missing);
  }
});

test("the scoring chart switches between points, margin and home wins, each against last season's average", async ({ page }) => {
  await openOverview(page);
  const chart = sectionNamedPanel(page, "Scoring through the season");
  const canvas = chart.locator("canvas");
  for (const [view, axis] of [["Points", "Points per team"], ["Margin", "Winning margin"], ["Home wins", "Games won at home"]]) {
    const button = chart.getByRole("button", { name: view, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(canvas).toHaveAttribute("aria-label", new RegExp(`^${axis}.*; 2024-25 average`));
  }
  await expect(chart.locator("dl > div")).toHaveCount(3);
});

test("Streaks of the season: four season runs when finished, plus the current ones while a season runs", async ({ page }) => {
  await openOverview(page);
  const streaks = sectionNamedPanel(page, "Streaks of the season").locator(".kpi-chip .label");
  await expect(streaks).toHaveText(["Longest winning run", "Longest losing run", "Best home run", "Best road run"]);
  await page.goto("/2026/overview");
  await expect(streaks).toHaveText(
    ["Longest winning run", "Longest losing run", "Best home run", "Best road run", "Hottest now", "Coldest now"],
    { timeout: 30_000 },
  );
  for (const width of [320, 390, 1280, 1920]) {
    await page.setViewportSize({ width, height: HEIGHT });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
});

// F-12 and F-13: missing figures stay unavailable. Each test patches the live 2025 Regular Season responses in flight.
const patchJson = (page, matches, patch) =>
  page.route(matches, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    patch(json);
    await route.fulfill({ response, json });
  });
// The page asks by the season's address ("2025"), the API by its code.
const isPath = (suffix) => (url) => url.pathname.endsWith(`/api/seasons/${SEASON}/${suffix}`);
const rowNamed = (page, label) => sectionNamed(page, "Season in numbers").locator("tbody tr", { has: page.getByRole("rowheader", { name: label }) });

test("a game without both regulation scores leaves the overtime figures unavailable, while the close-game share stays", async ({ page }) => {
  await patchJson(page, isPath("phases/RS/results"), (json) => {
    json.results[0].games[0].regulationPointsFor = null;
  });
  await openOverview(page);
  const overtime = rowNamed(page, /^Went to overtime/);
  await expect(overtime.locator("th")).toHaveText("Went to overtime");
  await expect(overtime.locator("td").first()).toHaveText("—");
  await expect(overtime.locator("td").last()).toHaveText("");
  await expect(rowNamed(page, "Decided by 5 or fewer").locator("td").first()).toHaveText(/^\d+\.\d%$/);
});

test("missing league pace and rating show as unavailable, and clubs without ratings or expected wins are left out", async ({ page }) => {
  const { standings: advanced } = await get(page, "advanced/standings?scope=RS");
  const { standings: table } = await get(page, "phases/RS/standings");
  const nameOf = (code) => table.find((entry) => entry.clubCode === code).clubName;
  const byNet = [...advanced].sort((a, b) => (b.offensiveRating - b.defensiveRating) - (a.offensiveRating - a.defensiveRating));
  const luckiest = [...advanced].sort((a, b) => (b.wins - b.pythagoreanWins) - (a.wins - a.pythagoreanWins))[0];
  // The best club by net rating loses its offensive rating, the luckiest club its expected wins, and the league its averages.
  const unrated = byNet[0].clubCode === luckiest.clubCode ? byNet[1] : byNet[0];
  await patchJson(page, (url) => isPath("advanced/standings")(url) && url.searchParams.get("scope") === "RS", (json) => {
    for (const row of json.standings) {
      row.leaguePace = null;
      row.leagueOffensiveRating = null;
      if (row.clubCode === unrated.clubCode) row.offensiveRating = null;
      if (row.clubCode === luckiest.clubCode) row.pythagoreanWins = null;
    }
  });
  await openOverview(page);
  await expect(rowNamed(page, "Pace").locator("td").first()).toHaveText("—");
  await expect(rowNamed(page, "Offensive rating").locator("td").first()).toHaveText("—");

  const canvas = sectionNamed(page, "Team landscape").locator("canvas");
  await expect(canvas).toHaveAttribute("aria-label", /^Clubs by offensive and defensive rating\. Best net rating: /);
  await expect(canvas).not.toHaveAttribute("aria-label", new RegExp(`Best net rating: ${nameOf(unrated.clubCode).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")},`));
  const achievers = sectionNamed(page, "Over- and under-achievers");
  await expect(achievers.getByRole("list").first().getByRole("listitem")).toHaveCount(3);
  for (const code of [luckiest.clubCode, unrated.clubCode]) {
    await expect(achievers.locator(`a[href$="-${code.toLowerCase()}"]`)).toHaveCount(0);
  }
});
