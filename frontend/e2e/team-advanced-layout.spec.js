import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

// The team page's Advanced tab. The club is live; the advanced, league, player and lineup answers are mocked (in the shapes the live
// endpoints return) so that each case has the ranks, gaps and samples it needs.
const API = "http://localhost:3000/api/seasons";
async function liveTeam(page) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  const { teams } = await (await page.request.get(`${API}/${code}/teams`)).json();
  const team = [...teams].sort((a, b) => (b.name ?? "").length - (a.name ?? "").length)[0];
  return { slug, team };
}

const ADVANCED_URL = (url) => /\/api\/seasons\/[^/]+\/teams\/[^/]+\/advanced$/.test(url.pathname);
const LINEUPS_URL = (url) => /\/api\/seasons\/[^/]+\/teams\/[^/]+\/lineups$/.test(url.pathname);
const STANDINGS_URL = (url) => /\/api\/seasons\/[^/]+\/advanced\/standings$/.test(url.pathname);
const FLOW_URL = (url) => /\/api\/seasons\/[^/]+\/advanced\/game-flow$/.test(url.pathname);
const PLAYERS_URL = (url) => /\/api\/seasons\/[^/]+\/teams\/[^/]+\/players-advanced$/.test(url.pathname);

// ---- Mocked answers, in the live shapes ----

// Rounds with their own ratings (jagged) and the cumulative season-to-date ratings that are their running mean; `gaps` are rounds the
// club did not play (no ratings, no games).
function trendOf(rounds, { gaps = [] } = {}) {
  let played = 0;
  let offenseSum = 0;
  let defenseSum = 0;
  return Array.from({ length: rounds }, (_, index) => {
    const skipped = gaps.includes(index + 1);
    const own = { offense: 112 + 14 * Math.sin(index * 1.7), defense: 110 + 12 * Math.cos(index * 1.3) };
    if (!skipped) {
      played += 1;
      offenseSum += own.offense;
      defenseSum += own.defense;
    }
    const offensive = offenseSum / Math.max(played, 1);
    const defensive = defenseSum / Math.max(played, 1);
    return {
      round: index + 1,
      gamesPlayed: played,
      roundGames: skipped ? 0 : 1,
      roundPossessions: skipped ? null : 72,
      roundOffensiveRating: skipped ? null : own.offense,
      roundDefensiveRating: skipped ? null : own.defense,
      roundNetRating: skipped ? null : own.offense - own.defense,
      offensiveRating: offensive,
      defensiveRating: defensive,
      netRating: offensive - defensive,
      pace: 72,
      srs: null,
      adjNetRating: null,
    };
  });
}

function splitsOf({ home = [19, 11], away = [19, 5], last5 = [5, 3], last10 = [10, 7] } = {}) {
  const part = (key, [games, wins], net) => ({
    [`${key}Games`]: games,
    [`${key}Wins`]: wins,
    [`${key}Mov`]: games ? net / 2 : null,
    [`${key}OffensiveRating`]: games ? 110.58 : null,
    [`${key}DefensiveRating`]: games ? 114.34 : null,
    [`${key}NetRating`]: games ? net : null,
    [`${key}Pace`]: games ? 74.03 : null,
  });
  return { roundNumber: 38, ...part("home", home, -3.765), ...part("away", away, 9.734), ...part("last5", last5, 2.335), ...part("last10", last10, 4.7476) };
}

const PBP = {
  games: 38,
  countedPossessions: 2804,
  timedGames: 38,
  timeLeadingSeconds: 36224,
  timeTrailingSeconds: 49310,
  timeTiedSeconds: 6866,
  runs6Plus: 117,
  clutchGames: 24,
  clutchSeconds: 5825,
  clutchPointsFor: 215,
  clutchPointsAgainst: 213,
  avgPossessionSeconds: 16.560287,
  leadChangesPerGame: 6.631579,
  tiesPerGame: 4.631579,
  largestLead: 26,
  longestRun: 18,
  assistedFgPct: 0.58348,
};

function advancedOf({ scope = "RS", scopes = ["RS", "all"], rounds = 38, trend = trendOf(rounds), splits = splitsOf(), pbp = PBP } = {}) {
  return { scope, scopes, trend, splits, pbp, zones: [] };
}

// A league of 20 in which the club has the asked rank in each field (10th unless said), by moving the others above or below it.
const LOWER_IS_BETTER = new Set(["defensiveRating", "adjDefensiveRating", "relativeDefensiveRating", "tovPct", "oppEfgPct", "oppFtRate"]);
const OWN = {
  gamesPlayed: 38, wins: 24, possessions: 2800, mov: 0.2, pythagoreanWins: 20.1, pace: 72.22, offensiveRating: 109.48, defensiveRating: 109.19, netRating: 0.29,
  relativeOffensiveRating: -5.45, relativeDefensiveRating: -5.74, relativePace: -3.1, srs: 0.2, sos: 0, sov: -2.2, adjOffensiveRating: 109.2, adjDefensiveRating: 108.9,
  adjNetRating: 0.3, efgPct: 0.514, tovPct: 0.128, orbPct: 0.279, drbPct: 0.689, ftRate: 0.242, oppEfgPct: 0.521, oppTovPct: 0.161, oppFtRate: 0.242, trueShootingPct: 0.554, assistRatio: 0.678,
};
function leagueOf(clubCode, { ranks = {}, own = {}, connected = true } = {}) {
  const mine = { ...OWN, ...own };
  const others = Array.from({ length: 19 }, (_, index) => {
    const row = { clubCode: `X${index}`, clubTvCode: `X${index}`, connected };
    for (const [field, value] of Object.entries(mine)) {
      const ahead = index + 1 < (ranks[field] ?? 10);
      const step = (Math.abs(value) < 1 && field.match(/Pct|Rate$|Ratio/) ? 0.001 : 0.1) * (index + 1);
      row[field] = ["gamesPlayed", "wins"].includes(field) ? value : (value ?? 100) + (ahead === !LOWER_IS_BETTER.has(field) ? step : -step);
    }
    return row;
  });
  return { scope: "RS", scopes: ["RS", "all"], round: 38, rounds: [38], standings: [{ clubCode, clubTvCode: "OWN", connected, ...mine }, ...others] };
}

const flowOf = (clubCode) => ({ scope: "RS", clubs: [{ clubCode, ...PBP }, { clubCode: "X1", ...PBP, games: 10, runs6Plus: 60, longestRun: 25, largestLead: 10 }] });

// The tab with every answer mocked; a payload may be a function of the request, or a status number for a failure.
async function openAdvanced(page, { slug, team, payload = advancedOf(), standings = leagueOf(team.clubCode), flow = flowOf(team.clubCode), players = [], lineups = [], query = "" }) {
  const answer = (url, value) => page.route(url, async (route) => {
    const body = typeof value === "function" ? await value(new URL(route.request().url()).searchParams) : value;
    return typeof body === "number" ? route.fulfill({ status: body, json: { error: "mocked" } }) : route.fulfill({ json: body });
  });
  await answer(ADVANCED_URL, payload);
  await answer(STANDINGS_URL, standings);
  await answer(FLOW_URL, flow);
  await answer(PLAYERS_URL, Array.isArray(players) ? { scope: "RS", round: 38, earlySeason: false, players } : players);
  await answer(LINEUPS_URL, Array.isArray(lineups) ? { scope: "RS", size: 5, minPossessions: 100, lineups } : lineups);
  await page.goto(`/${slug}/teams/${team.clubCode}?tab=advanced${query}`);
}

// A promise a mocked answer waits on, so a test can look at the page while a request is out.
function gate() {
  let open;
  const wait = new Promise((resolve) => { open = resolve; });
  return { wait, open };
}

const section = (page, name) => page.locator("#team-advanced-panel").getByRole("region", { name, exact: true });
const profileOf = (page) => page.locator(".advanced-profile > div");
const row = (scope, label) => scope.locator("details").filter({ has: scope.page().locator("summary .advanced-label", { hasText: new RegExp(`^${label.replace(/[+/.]/g, "\\$&")}$`) }) });

// ---- The opening ----

test("the opening gives four headline ratings with their ranks, and inspects any played round", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  const trend = trendOf(12, { gaps: [3] });
  Object.assign(trend[4], { roundOffensiveRating: 77.53, roundDefensiveRating: 101.49, roundNetRating: -23.96 });
  Object.assign(trend[5], { roundGames: 2 });
  Object.assign(trend[6], { roundOffensiveRating: null, roundDefensiveRating: null, roundNetRating: null });
  await openAdvanced(page, { slug, team, payload: advancedOf({ trend }), standings: leagueOf(team.clubCode, { ranks: { offensiveRating: 20, defensiveRating: 4, pace: 20 } }) });
  await expect(profileOf(page)).toHaveText(["Offensive rating109.520th of 20", "Defensive rating109.24th of 20", "Net rating+0.310th of 20", "Pace72.220th of 20"], { timeout: 30_000 });
  // Better is lower for the defense, and a slow pace is not a weakness.
  await expect(profileOf(page).getByText("4th of 20")).toHaveClass(/text-success/);
  await expect(profileOf(page).getByText("20th of 20").last()).toHaveClass(/muted/);

  const rounds = section(page, "Ratings by round");
  const averages = rounds.getByTestId("ratings-averages");
  const last = trend.at(-1);
  await expect(averages).toHaveText(`Regular season averageOffense ${last.offensiveRating.toFixed(1)}Defense ${last.defensiveRating.toFixed(1)}Net ${last.netRating > 0 ? "+" : ""}${last.netRating.toFixed(1)}over 11 games`);
  await expect(rounds.locator("canvas")).toHaveAttribute("data-average-offense", String(Number(last.offensiveRating.toFixed(1))));
  const picker = rounds.getByRole("combobox", { name: "Round" });
  const shown = rounds.getByRole("group", { name: "Selected round" });
  // It opens on the last played round, and the round the club sat out is not offered.
  await expect(picker).toHaveValue("12");
  await expect(picker.locator("option")).toHaveCount(11);

  const calls = [];
  page.on("request", (request) => { if (request.url().includes("/api/")) calls.push(request.url()); });
  const before = await averages.textContent();
  await picker.focus();
  await picker.press("5");
  await expect(picker).toHaveValue("5");
  await expect(shown).toHaveText("Round 5Offense 77.5Defense 101.5Net -24.0");
  await picker.selectOption("6");
  await expect(shown).toContainText("over 2 games");
  await picker.selectOption("7");
  await expect(shown).toHaveText("Round 7Offense —Defense —Net —");
  await expect(averages).toHaveText(before);
  await section(page, "League ranks").getByRole("button", { name: "Lowest" }).click();
  expect(calls).toEqual([]);
});

test("a short season shows its round without a chart", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await openAdvanced(page, { slug, team, payload: advancedOf({ rounds: 1 }) });
  await expect(page.getByText("Not enough rounds played yet to chart the ratings.")).toBeVisible({ timeout: 30_000 });
  await expect(section(page, "Ratings by round").getByRole("group", { name: "Selected round" })).toContainText("Offense 112.0");
  await expect(page.locator("#team-advanced-panel canvas")).toHaveCount(0);
});

test("League ranks picks the highest and lowest measures, with ties in a fixed order", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  // Pace is first and the schedule last, but neither end of those is good; eFG%, true shooting and the offense tie for last.
  await openAdvanced(page, { slug, team, standings: leagueOf(team.clubCode, {
    own: { orbPct: null },
    ranks: { tovPct: 2, assistRatio: 3, defensiveRating: 4, relativeDefensiveRating: 1, efgPct: 20, trueShootingPct: 20, offensiveRating: 20, pace: 1, sos: 20 },
  }) });
  const ranks = section(page, "League ranks");
  const names = ranks.locator("li span.font-semibold");
  await expect(names).toHaveText(["Turnover %", "Assist ratio", "eFG%", "True shooting %"], { timeout: 30_000 });
  await expect(ranks.locator("li").first()).toContainText("2nd of 20");
  await expect(ranks.locator("li").first()).toContainText("12.8%");
  await ranks.getByRole("button", { name: "Highest" }).click();
  await expect(names).toHaveText(["Turnover %", "Assist ratio", "Defensive rating"]);
  await ranks.getByRole("button", { name: "Lowest" }).click();
  await expect(names).toHaveText(["eFG%", "True shooting %", "Offensive rating"]);
});

// ---- League benchmarks and Four Factors ----

test("the 27 measures keep their value, rank, average, definition and league best", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await openAdvanced(page, { slug, team, standings: leagueOf(team.clubCode, { ranks: { defensiveRating: 4 } }) });
  const benchmarks = section(page, "League benchmarks");
  await expect(benchmarks.locator("details")).toHaveCount(17, { timeout: 30_000 });
  await expect(section(page, "Four factors").locator("details")).toHaveCount(10);
  const defense = row(benchmarks, "Defensive rating");
  await expect(defense.locator("summary")).toContainText("109.24th of 20League average");
  await expect(defense.locator("p")).toBeHidden();
  await defense.locator("summary").focus();
  await page.keyboard.press("Enter");
  // Three clubs allow less; the best of them is 0.3 lower.
  await expect(defense.locator("p")).toHaveText("Points allowed per 100 possessions. Lower is better. League best 108.9.");
  const net = row(benchmarks, "Net rating");
  await expect(net.locator("summary")).toContainText("League average 0.0");
  await row(benchmarks, "Pace").locator("summary").click();
  await expect(row(benchmarks, "Pace").locator("p")).toContainText("Neither end is better. League high 73.1.");
  await expect(benchmarks.getByText(/After round 38, against the 20 clubs of the stage/)).toBeVisible();
});

test("before the schedule links every club, the schedule figures are blank with a note", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await openAdvanced(page, { slug, team, standings: leagueOf(team.clubCode, { connected: false, ranks: { srs: 1, adjNetRating: 1 } }) });
  const benchmarks = section(page, "League benchmarks");
  await expect(benchmarks.getByText(/appear once the games played link every club/)).toBeVisible({ timeout: 30_000 });
  await expect(row(benchmarks, "SRS").locator("summary")).toHaveText("SRS——League average —");
  await expect(row(benchmarks, "Offensive rating").locator("summary")).toContainText("10th of 20");
  await expect(section(page, "League ranks").getByText("SRS")).toHaveCount(0);
});

// ---- Requests that wait or fail ----

test("changing the stage never shows the old stage's figures, and Back returns to them", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  const all = gate();
  await openAdvanced(page, { slug, team, payload: async (params) => {
    if (params.get("scope") !== "all") return advancedOf();
    await all.wait;
    return advancedOf({ scope: "all", rounds: 20 });
  } });
  const scopes = page.getByRole("tablist", { name: "Advanced stats scope" });
  await expect(page.getByTestId("ratings-averages")).toContainText("over 38 games", { timeout: 30_000 });
  await scopes.getByRole("tab", { name: "All games" }).click();
  await expect(scopes.getByRole("tab", { name: "All games" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#team-advanced-panel > [aria-busy='true']")).toBeVisible();
  await expect(page.locator(".team-advanced > [role='status']")).toHaveText("Loading All games");
  await expect(profileOf(page)).toHaveCount(0);
  await expect(page.locator("#team-advanced-panel table")).toHaveCount(0);
  all.open();
  await expect(page.getByTestId("ratings-averages")).toContainText("All games average");
  await expect(page.getByTestId("ratings-averages")).toContainText("over 20 games");
  await page.goBack();
  await expect(scopes.getByRole("tab", { name: "Regular season" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("ratings-averages")).toContainText("over 38 games");
});

test("a stage that fails keeps the selector and can be retried", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  let fail = true;
  await openAdvanced(page, { slug, team, payload: (params) => (params.get("scope") !== "all" ? advancedOf() : fail ? 500 : advancedOf({ scope: "all" })) });
  const scopes = page.getByRole("tablist", { name: "Advanced stats scope" });
  await scopes.getByRole("tab", { name: "All games" }).click({ timeout: 30_000 });
  await expect(page.getByText("Could not load the advanced stats for All games.")).toBeVisible({ timeout: 20_000 });
  await expect(scopes.getByRole("tab")).toHaveCount(2);
  fail = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByTestId("ratings-averages")).toContainText("All games average");
});

test("a historical stage opens from its address", async ({ page }) => {
  await page.goto("/2015/teams/OLY?tab=advanced&scope=TS");
  await expect(page.getByRole("tablist", { name: "Advanced stats scope" }).getByRole("tab", { name: "Top 16" })).toHaveAttribute("aria-selected", "true", { timeout: 30_000 });
  await expect(page.getByTestId("ratings-averages")).toContainText("Top 16 average");
});

test("without the league standings the club's own figures stay, and one retry brings the ranks", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  let fail = true;
  await openAdvanced(page, { slug, team, standings: () => (fail ? 500 : leagueOf(team.clubCode)), players: [impactPlayer(0)], lineups: lineupsOf() });
  const benchmarks = section(page, "League benchmarks");
  await expect(benchmarks.getByText("Could not load the league comparison.")).toBeVisible({ timeout: 20_000 });
  const last = advancedOf().trend.at(-1);
  await expect(profileOf(page).first()).toHaveText(`Offensive rating${last.offensiveRating.toFixed(1)}No rank`);
  await expect(section(page, "Ratings by round").locator("canvas")).toBeVisible();
  await expect(section(page, "Home, away and recent form").locator("tbody")).toHaveCount(5);
  await expect(section(page, "Player impact").locator("li")).toHaveCount(1);
  await expect(section(page, "Lineups").locator("li")).toHaveCount(10);
  fail = false;
  await benchmarks.getByRole("button", { name: "Retry" }).click();
  await expect(profileOf(page).first()).toContainText("10th of 20");
  await expect(section(page, "Four factors").locator("details")).toHaveCount(10);
});

// ---- Form and game flow ----

test("the form table reads each split against the stage, and a split without games keeps its count", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await openAdvanced(page, { slug, team, payload: advancedOf({ splits: splitsOf({ home: [1, 1], away: [0, 0], last5: [1, 1], last10: [1, 1] }) }) });
  const form = section(page, "Home, away and recent form");
  const cells = (label) => form.locator("tbody").filter({ has: page.getByRole("rowheader", { name: label, exact: true }) }).locator("tr").first().locator("td");
  await expect(cells("Regular season")).toHaveText(["38", "24-14", "+0.2", "109.5", "109.2", "72.2", "+0.3", "Stage"], { timeout: 30_000 });
  // The change is the difference of the two figures shown: -3.8 against +0.3.
  await expect(cells("Home")).toHaveText(["1", "1-0", "-1.9", "110.6", "114.3", "74.0", "-3.8", "-4.1"]);
  await expect(cells("Away")).toHaveText(["0", "—", "—", "—", "—", "—", "—", "—"]);
});

const FACTS = ["Clutch margin", "Lead changes / game", "Ties / game", "Largest lead", "Longest run", "Runs of 6+", "Assisted FG", "Possessions / game", "Possession length"];

test("game flow keeps nine defined facts with their ranks, and loses only the ranks when they fail", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  let fail = true;
  await openAdvanced(page, { slug, team, flow: () => (fail ? 500 : flowOf(team.clubCode)) });
  const flow = section(page, "Game flow");
  await expect(flow.locator("summary .advanced-label")).toHaveText(FACTS, { timeout: 30_000 });
  await expect(flow.getByText("Could not load the league ranks for these figures.")).toBeVisible({ timeout: 20_000 });
  await expect(row(flow, "Longest run")).toContainText("18 pts");
  await expect(flow.locator(".flow-split").first()).toHaveText("Leading39%Tied7%Trailing53%");
  await expect(flow.locator(".flow-split").last()).toHaveText("Points for215Points against213");
  await expect(flow.getByText("97 clutch minutes over 24 games: the last five minutes with a margin of 5 or less.")).toBeVisible();
  fail = false;
  await flow.getByRole("button", { name: "Retry" }).click();
  await expect(row(flow, "Longest run").locator("summary")).toContainText("2nd of 2");
  // 117 runs in 38 games trail another club's 60 in 10.
  await expect(row(flow, "Runs of 6+").locator("summary")).toContainText("1172nd of 2");
  await row(flow, "Possessions / game").locator("summary").click();
  await expect(row(flow, "Possessions / game").locator("p")).toContainText("Counted from the play-by-play");
});

test("game flow without timed games, clutch minutes or a play-by-play says so", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  const untimed = { ...PBP, timeLeadingSeconds: null, timeTrailingSeconds: null, timeTiedSeconds: null, clutchPointsFor: null, clutchPointsAgainst: null, clutchSeconds: 0, longestRun: null, avgPossessionSeconds: null };
  await openAdvanced(page, { slug, team, payload: (params) => (params.get("scope") === "all" ? advancedOf({ scope: "all", pbp: null }) : advancedOf({ pbp: untimed })) });
  const flow = section(page, "Game flow");
  await expect(flow.getByText("No clutch minutes yet")).toBeVisible({ timeout: 30_000 });
  await expect(flow.getByText("The time leading and trailing isn't recorded for these games.")).toBeVisible();
  await expect(row(flow, "Clutch margin").locator("summary b")).toHaveText("—");
  await expect(row(flow, "Possession length").locator("summary b")).toHaveText("—");
  await page.getByRole("tab", { name: "All games" }).click();
  await expect(flow.getByText("No play-by-play for this stage.")).toBeVisible();
  await expect(section(page, "Lineups").getByText(/which this stage doesn't have/)).toBeVisible();
});

test("the jumps move to a section and back without touching the address", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await openAdvanced(page, { slug, team, query: "&scope=RS" });
  await page.getByRole("navigation", { name: "Jump to a section" }).getByRole("button", { name: "Players" }).click({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Player impact" })).toBeFocused();
  await expect(page).toHaveURL(/\?tab=advanced&scope=RS$/);
  await page.getByRole("button", { name: "Back to top" }).click();
  await expect(page.getByRole("navigation", { name: "Jump to a section" })).toBeFocused();
});

// ---- Lineups ----

const SURNAMES = ["Bonga-Aleksandropoulos", "Osetkowski", "Brown", "Fernando", "Payne", "Whitaker-McIntyre", "Nunn", "Okobo", "Lessort", "Hezonja"];

// Ten lineups of `size` players with long surnames; the first has the best net rating, the third the most possessions.
function lineupsOf(size = 5, count = 10) {
  return Array.from({ length: count }, (_, index) => {
    const names = Array.from({ length: size }, (_, player) => `${SURNAMES[(index + player) % SURNAMES.length].toUpperCase()}, ${["ISAAC", "DYLAN", "STERLING", "BRUNO", "CAMERON"][player % 5]}`);
    return {
      lineupSize: size,
      lineup: names.map((_, player) => `0${index}${player}`).join(","),
      lineupNames: names.join("; "),
      games: 6 + index,
      seconds: 3318 - index * 100,
      possessionsFor: index === 2 ? 190 : 102 + index,
      possessionsAgainst: 99,
      ortg: 116.67 - index,
      drtg: 109.09,
      netRating: 7.58 - index * 1.4,
    };
  });
}

function impactPlayer(index, overrides = {}) {
  return {
    personKey: `P${index}`,
    playerName: `${SURNAMES[index % SURNAMES.length].toUpperCase()}, ${["ISAAC", "DYLAN", "STERLING", "BRUNO", "CAMERON"][index % 5]}`,
    secondsPlayed: 30_000 - index * 1_000,
    onSeconds: 30_000 - index * 1_000,
    onNetRating: 4 - index,
    offNetRating: -2 + index,
    netRatingDiff: 6 - index * 2,
    rapm: 0.5 - index * 0.2,
    rapmOffense: 0.3,
    rapmDefense: 0.2 - index * 0.2,
    winShares: 1 + index * 0.4,
    offWinShares: 0.5 + index * 0.2,
    defWinShares: 0.5 + index * 0.2,
    ...overrides,
  };
}

// Answers like the endpoint: a size's lineups when the minimum is at most `reachable`; `held` delays the asked "size-minimum" pairs.
function lineupAnswers({ reachable = 100, held = {}, calls = [], fail = () => false, possessions } = {}) {
  return async (params) => {
    const size = Number(params.get("size"));
    const minPossessions = Number(params.get("minPossessions"));
    calls.push(`${size}-${minPossessions}`);
    await held[`${size}-${minPossessions}`]?.wait;
    if (fail(size, minPossessions)) return 500;
    const lineups = minPossessions <= reachable ? lineupsOf(size) : [];
    // One lineup whose possessions tell which request it came from.
    if (possessions) lineups.splice(0, 10, { ...lineups[0], possessionsFor: possessions(minPossessions) });
    return { scope: "RS", size, minPossessions, lineups };
  };
}

test("a new lineup size or minimum hides the old rows until its own arrive", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  const held = { "2-100": gate(), "2-300": gate() };
  await openAdvanced(page, { slug, team, lineups: lineupAnswers({ reachable: 300, held, possessions: (minimum) => (minimum === 300 ? 311 : 154) }) });
  const lineups = section(page, "Lineups");
  const busy = lineups.locator("[aria-busy='true']");
  const minimum = lineups.getByLabel("Minimum possessions");
  await lineups.getByRole("tab", { name: "3-man" }).click({ timeout: 30_000 });
  await expect(lineups.locator("li")).toHaveCount(1);
  await expect(lineups.getByText("Lineups with 100+ possessions.")).toBeVisible();

  await lineups.getByRole("tab", { name: "2-man" }).click();
  await expect(busy).toBeVisible();
  await expect(lineups.locator("li")).toHaveCount(0);
  await expect(lineups.getByText(/Best net rating|Lineups with|has reached/)).toHaveCount(0);
  await expect(lineups.getByRole("tab", { name: "2-man" })).toBeFocused();
  held["2-100"].open();
  await expect(lineups.getByText("154 possessions")).toBeVisible();

  await minimum.selectOption("300");
  await expect(busy).toBeVisible();
  await expect(lineups.getByText("154 possessions")).toHaveCount(0);
  await expect(minimum).toHaveValue("300");
  // Two quick changes: only the last choice may show.
  await lineups.getByRole("tab", { name: "3-man" }).click();
  await lineups.getByRole("tab", { name: "2-man" }).click();
  await expect(busy).toBeVisible();
  held["2-300"].open();
  await expect(lineups.getByText("311 possessions")).toBeVisible();
  await expect(lineups.getByText("Lineups with 300+ possessions.")).toBeVisible();
  await expect(lineups.getByText("Best net rating")).toBeVisible();
});

test("Auto falls back to 50 possessions, a chosen minimum does not, and the empty message offers a way out", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  const calls = [];
  await openAdvanced(page, { slug, team, lineups: lineupAnswers({ reachable: 50, calls }) });
  const lineups = section(page, "Lineups");
  await expect(lineups.getByText("No 5-man lineup has reached 100 possessions yet, so this shows 50+.")).toBeVisible({ timeout: 30_000 });
  expect(calls).toEqual(["5-100", "5-50"]);
  await expect(lineups.locator("li")).toHaveCount(10);
  // Full names, with the most used lineup marked where it stands.
  await expect(lineups.locator("li").first()).toContainText("ISAAC BONGA-ALEKSANDROPOULOS · DYLAN OSETKOWSKI");
  await expect(lineups.locator("li").nth(2)).toContainText("Most used");

  const minimum = lineups.getByLabel("Minimum possessions");
  await minimum.selectOption("200");
  await expect(lineups.getByText("No 5-man lineup has reached 200 possessions in this stage yet.")).toBeVisible();
  expect(calls.slice(2)).toEqual(["5-200"]);
  await lineups.getByRole("button", { name: "Lower to 50 possessions" }).click();
  await expect(minimum).toHaveValue("50");
  await expect(minimum).toBeFocused();
  await expect(lineups.locator("li")).toHaveCount(10);
});

test("rank averages and empty lineup actions stay inside their panels at double text size", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await page.setViewportSize({ width: 320, height: 844 });
  await openAdvanced(page, { slug, team });
  const lineups = section(page, "Lineups");
  const minimum = lineups.getByLabel("Minimum possessions");
  const ranks = page.getByRole("list", { name: "League ranks" });
  await expect(ranks.getByRole("listitem")).toHaveCount(4);
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [value, name] of [["auto", "Show 3-man lineups"], ["300", "Lower to 50 possessions"]]) {
      await minimum.selectOption(value);
      const action = lineups.getByRole("button", { name });
      await expect(action).toBeVisible();
      await expect.poll(() => action.evaluate((button) => {
        const panel = button.closest(".panel").getBoundingClientRect();
        const bounds = button.getBoundingClientRect();
        return bounds.left >= panel.left && bounds.right <= panel.right;
      })).toBe(true);
    }
    expect(await ranks.evaluate((list) => list.scrollWidth - list.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("an empty 5-man view leads to the 3-man one, and a failed request can be retried", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  let failing = true;
  const answers = lineupAnswers({ reachable: 100, fail: (size) => failing && size === 3 });
  await openAdvanced(page, { slug, team, lineups: async (params) => (params.get("size") === "5" ? { lineups: [] } : answers(params)) });
  const lineups = section(page, "Lineups");
  await expect(lineups.getByText("No 5-man lineup has reached 50 possessions in this stage yet.")).toBeVisible({ timeout: 30_000 });
  await lineups.getByRole("button", { name: "Show 3-man lineups" }).click();
  await expect(lineups.getByRole("tab", { name: "3-man" })).toBeFocused();
  await expect(lineups.getByText("Could not load the 3-man lineups.")).toBeVisible({ timeout: 20_000 });
  failing = false;
  await lineups.getByRole("button", { name: "Retry" }).click();
  await expect(lineups.locator("li")).toHaveCount(10);
});

// ---- Player impact ----

test("player impact is one list, sorted by either measure, each with its own minimum", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  const players = [
    impactPlayer(0, { winShares: 0.3, offWinShares: 0.5, defWinShares: -0.2 }),
    impactPlayer(1, { netRatingDiff: 0, winShares: -0.2, offWinShares: -0.3, defWinShares: 0.1 }),
    // Enough minutes played but not on court, then the other way round, then neither.
    impactPlayer(2, { onSeconds: 5_900, netRatingDiff: 30, winShares: 2 }),
    impactPlayer(3, { secondsPlayed: 5_900, netRatingDiff: -8, winShares: 5 }),
    impactPlayer(4, { secondsPlayed: 3_000, onSeconds: 3_000, netRatingDiff: 40, winShares: 0.4 }),
  ];
  await openAdvanced(page, { slug, team, players });
  const impact = section(page, "Player impact");
  const rows = impact.locator("li");
  const shown = (measure) => rows.locator(`[data-measure="${measure}"]`);
  await expect(rows).toHaveCount(4, { timeout: 30_000 });
  await expect(shown("onOff")).toHaveText(["On/off +6.0", "On/off 0.0", "On/off -8.0", "On/off —"]);
  await impact.getByRole("button", { name: "Win shares" }).click();
  await expect(shown("winShares")).toHaveText(["Win shares 2.0", "Win shares 0.3", "Win shares -0.2", "Win shares —"]);
  await expect(shown("onOff")).toHaveText(["On/off —", "On/off +6.0", "On/off 0.0", "On/off -8.0"]);
  // The loss runs left from the middle of the same scale: a tenth of the leader's 2.0.
  const bar = rows.nth(2).locator(".impact-bar .bg-error");
  await expect(bar).toHaveAttribute("style", /width: 5%/);
  await expect(impact.getByText("Team win shares 7.5, including players under 100 minutes.")).toBeVisible();

  await rows.nth(1).locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(rows.nth(1).locator("dl")).toContainText("+0.5 offense · -0.2 defense");
  await expect(rows.nth(1).locator("dl")).toContainText("+4.0 on court · -2.0 off");
  await expect(rows.nth(1).locator("dl")).toContainText("+0.5 overall · +0.3 offense · +0.2 defense");
  await expect(rows.nth(1).getByRole("link")).toHaveAttribute("href", `/${slug}/players/isaac-bonga-aleksandropoulos-p0`);
});
