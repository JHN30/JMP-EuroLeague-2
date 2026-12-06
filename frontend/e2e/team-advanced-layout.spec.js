import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

// The team page's Advanced tab. The club is live; the advanced and lineups answers are mocked (in the shapes the live endpoints return) so that
// each case has the size it needs: a full season of rounds, a short one, lineups with long names.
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

function advancedOf({ rounds = 38, splits = splitsOf(), pbp = PBP } = {}) {
  return { scope: "RS", scopes: ["RS", "all"], trend: trendOf(rounds), splits, pbp, zones: [] };
}

const mockAdvanced = (page, payload) => page.route(ADVANCED_URL, (route) => route.fulfill({ json: payload }));

async function openAdvanced(page, { slug, team, payload = advancedOf(), lineups = { lineups: [] } }) {
  await mockAdvanced(page, payload);
  await page.route(LINEUPS_URL, (route) => route.fulfill({ json: { scope: "RS", size: 5, minPossessions: 100, ...lineups } }));
  await page.goto(`/${slug}/teams/${team.clubCode}`);
  await page.getByRole("tab", { name: "Advanced", exact: true }).click();
}

const block = (page, title) => page.locator("#team-advanced-panel section", { has: page.getByRole("heading", { name: title }) });

// ---- Ratings ----

test("the Ratings chart carries the season averages of the last round", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await openAdvanced(page, { slug, team });
  const ratings = block(page, "Offense and defense through the season").first();
  await expect(ratings).toBeVisible({ timeout: 30_000 });
  const canvas = ratings.locator("canvas");
  await expect(canvas).toBeVisible();
  // The caption says what the points and the dashed lines are, and the season averages are the cumulative values after the last round.
  await expect(ratings.locator("p.muted").last()).toContainText("dashed lines are the season averages");
  await expect(ratings.locator("p.muted").last()).toContainText("dashed lines are the season averages");
  const last = advancedOf().trend.at(-1);
  await expect(canvas).toHaveAttribute("data-average-offense", String(Number(last.offensiveRating.toFixed(1))));
  await expect(canvas).toHaveAttribute("data-average-defense", String(Number(last.defensiveRating.toFixed(1))));
  const averages = ratings.getByTestId("ratings-averages");
  await expect(averages).toContainText(`Offense ${last.offensiveRating.toFixed(1)}`);
  await expect(averages).toContainText(`Defense ${last.defensiveRating.toFixed(1)}`);
  await expect(averages).toContainText("over 38 games");

});

test("a short season has no ratings chart", async ({ page }) => {
  const { slug, team } = await liveTeam(page);

  await openAdvanced(page, { slug, team, payload: advancedOf({ rounds: 1 }) });
  await expect(page.getByText("Not enough rounds played yet to chart the ratings.")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#team-advanced-panel canvas")).toHaveCount(0);
});

// ---- Strength and four factors (the live league standings) ----

const STANDINGS_URL = (url) => /\/api\/seasons\/[^/]+\/advanced\/standings$/.test(url.pathname);
const PLAYERS_URL = (url) => /\/api\/seasons\/[^/]+\/teams\/[^/]+\/players-advanced$/.test(url.pathname);
const RANK = /^\d+(st|nd|rd|th) of \d+$/;

test("the strength tiles and tables and the four factors show each value with its league rank and average", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await openAdvanced(page, { slug, team });
  const strength = block(page, "How strong the team is");
  const tiles = strength.locator(".grid > .panel");
  await expect(tiles).toHaveCount(4, { timeout: 30_000 });
  // (Each label carries its tip for screen readers, so the labels are matched by how they start.)
  await expect(tiles.locator(".eyebrow")).toHaveText([/^Net rating/, /^Adjusted net/, /^SRS/, /^Schedule/]);
  // Every table row has a value, a rank and the league average.
  const tableRows = strength.locator("tbody tr");
  await expect(tableRows).toHaveCount(17);
  await expect(tableRows.filter({ hasText: "Offensive rating" }).first().locator("td").nth(2)).toHaveText(RANK);
  // A figure that measures clubs against each other averages zero, said with its reason; the league's best is beside it.
  const net = tableRows.filter({ hasText: /^Net rating/ });
  await expect(net.locator("td").nth(3)).toHaveText(/^0 \(Zero for the league as a whole/);
  await expect(net.locator("td").nth(4)).toHaveText(/^[+-]\d+\.\d$/);
  await expect(strength.getByText(/After round \d+, against the \d+ clubs of the stage/)).toBeVisible();

  const factors = block(page, "What wins possessions, at both ends");
  await expect(factors.locator("li")).toHaveCount(10);
  await expect(factors.locator("li").filter({ hasText: "League" })).toHaveCount(10);

});

test("before the schedule links every club, the schedule figures are blank with a note", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await page.setViewportSize({ width: 390, height: HEIGHT });
  await page.route(STANDINGS_URL, async (route) => {
    const live = await (await route.fetch()).json();
    await route.fulfill({ json: { ...live, standings: live.standings.map((row) => ({ ...row, connected: false })) } });
  });
  await openAdvanced(page, { slug, team });
  const strength = block(page, "How strong the team is");
  await expect(strength.getByText(/appear once the games played link every club/)).toBeVisible({ timeout: 30_000 });
  const srs = strength.locator("tbody tr").filter({ hasText: /^SRS/ });
  await expect(srs.locator("td").nth(1)).toHaveText("—");
  await expect(srs.locator("td").nth(2)).toHaveText("—");
  // The ratings that don't depend on the schedule keep their ranks.
  await expect(strength.locator("tbody tr").filter({ hasText: "Offensive rating" }).first().locator("td").nth(2)).toHaveText(RANK);
});

// ---- Splits and Play by play ----

test("the Splits are one table under the season row, and the facts carry league ranks", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await openAdvanced(page, { slug, team });
  const splits = block(page, "Home, away and recent form");
  const rows = splits.locator("tbody tr");
  await expect(rows).toHaveCount(5, { timeout: 30_000 });
  await expect(rows.first()).toContainText("Season");
  await expect(rows.nth(1)).toContainText("vs season");
  // Every column says what it is.
  await expect(splits.locator("th", { hasText: "ORtg" })).toContainText("points scored per 100 possessions");
  await expect(splits.locator("th", { hasText: "MOV" })).toContainText("Margin of victory");
  const flow = block(page, "How games unfold");
  const facts = flow.locator("div.border-t > div");
  await expect(facts).toHaveCount(9);
  await expect(facts.filter({ hasText: "Clutch margin" })).toContainText("+2");
  await expect(facts.getByText(RANK).first()).toBeVisible();

});

test("a split with one game or none, and a game flow without clutch or timed games, show dashes", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  const payload = advancedOf({
    splits: splitsOf({ home: [1, 1], away: [0, 0], last5: [1, 1], last10: [1, 1] }),
    pbp: { ...PBP, timeLeadingSeconds: null, timeTrailingSeconds: null, timeTiedSeconds: null, clutchPointsFor: null, clutchPointsAgainst: null, clutchSeconds: 0, longestRun: null, avgPossessionSeconds: null },
  });
  await openAdvanced(page, { slug, team, payload });
  const splits = block(page, "Home, away and recent form");
  const away = splits.locator("tbody tr").filter({ hasText: "Away" });
  await expect(away).toBeVisible({ timeout: 30_000 });
  await expect(away.locator("td").nth(1)).toHaveText("0");
  await expect(away.getByText("—").first()).toBeVisible();
  await expect(splits.locator("tbody tr").filter({ hasText: "Home" })).toContainText("1-0");
  await expect(page.getByText("No clutch minutes yet.")).toBeVisible();
  await expect(block(page, "How games unfold").locator("div.border-t > div").filter({ hasText: "Clutch margin" })).toContainText("—");
});

// ---- Lineups and the states ----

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

// Answers like the endpoint: the lineups of the asked size, none below a possessions minimum the mock sets.
function mockLineups(page, { reachable = 100, calls = [] } = {}) {
  return page.route(LINEUPS_URL, (route) => {
    const params = new URL(route.request().url()).searchParams;
    const size = Number(params.get("size"));
    const minimum = Number(params.get("minPossessions"));
    calls.push({ size, minimum });
    return route.fulfill({ json: { scope: "RS", size, minPossessions: minimum, lineups: minimum <= reachable ? lineupsOf(size) : [] } });
  });
}

test("the lineup size tabs and the minimum select ask for what they say, and the fallback and empty messages show", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  const calls = [];
  await mockAdvanced(page, advancedOf());
  await mockLineups(page, { reachable: 50, calls });
  await page.goto(`/${slug}/teams/${team.clubCode}`);
  await page.getByRole("tab", { name: "Advanced", exact: true }).click();
  const lineups = block(page, "Best lineups");

  // Auto asks for 100, finds none, and shows 50 with a note.
  await expect(lineups.getByText("No 5-man lineup has reached 100 possessions yet, so this shows 50+")).toBeVisible({ timeout: 30_000 });
  expect(calls.some((call) => call.size === 5 && call.minimum === 100)).toBe(true);
  expect(calls.some((call) => call.size === 5 && call.minimum === 50)).toBe(true);
  await expect(lineups.locator("li")).toHaveCount(10);
  // (The rows slide in, so the check waits for them to settle.)

  await lineups.getByRole("tab", { name: "3-man", exact: true }).click();
  await expect.poll(() => calls.some((call) => call.size === 3)).toBe(true);
  await lineups.getByRole("tab", { name: "2-man", exact: true }).click();
  await expect.poll(() => calls.some((call) => call.size === 2)).toBe(true);

  // A minimum nothing reaches: the empty message, which fits.
  await lineups.getByLabel("Minimum possessions").selectOption("200");
  await expect(lineups.getByText("No 2-man lineup has reached 200 possessions yet.")).toBeVisible();
  await expect(lineups.locator("li")).toHaveCount(0);
  expect(calls.some((call) => call.size === 2 && call.minimum === 200)).toBe(true);
});

// ---- Player impact ----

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

test("the player impact charts are sorted, leave out short samples, link the players", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  const players = [...Array.from({ length: 6 }, (_, index) => impactPlayer(index)), impactPlayer(6, { secondsPlayed: 3_000, onSeconds: 3_000, netRatingDiff: 40, winShares: 9 })];
  await page.route(PLAYERS_URL, (route) => route.fulfill({ json: { scope: "RS", round: 38, earlySeason: false, players } }));
  await openAdvanced(page, { slug, team });
  const impact = block(page, "Who drives the results");
  const onOff = impact.getByRole("list", { name: "On/off net rating" }).locator("li");
  const shares = impact.getByRole("list", { name: "Win shares" }).locator("li");
  // The player under 100 minutes is in neither chart.
  await expect(onOff).toHaveCount(6, { timeout: 30_000 });
  await expect(shares).toHaveCount(6);
  // On/off from the best difference; win shares from the most.
  await expect(onOff.first()).toContainText("+6.0");
  await expect(onOff.last()).toContainText("-4.0");
  await expect(shares.first()).toContainText("3.0");
  await expect(onOff.first().getByRole("link")).toHaveAttribute("href", `/${slug}/players/isaac-bonga-aleksandropoulos-p0`);
  await expect(impact.getByText(/Team total/)).toContainText("Team total");

});
