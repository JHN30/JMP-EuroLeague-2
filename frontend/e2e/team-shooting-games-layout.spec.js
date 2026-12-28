import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

// The team page's Games and Shooting tabs. The club is live; the games (and the shot charts) are mocked so that each case has the shape it needs.
const API = "http://localhost:3000/api/seasons";
const crest = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>";

async function liveTeam(page) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  const { teams } = await (await page.request.get(`${API}/${code}/teams`)).json();
  // The two clubs with the longest abbreviated names: the page's club and its opponent, to stretch the rows.
  const [team, rival] = [...teams].sort((a, b) => (b.abbreviatedName ?? "").length - (a.abbreviatedName ?? "").length);
  return { slug, code, team, rival };
}

async function openTab(page, slug, clubCode, tab) {
  await page.goto(`/${slug}/teams/${clubCode}`);
  await page.getByRole("tab", { name: tab, exact: true }).click();
}

const failing = (route) => route.fulfill({ status: 500, json: { error: "Mocked failure" } });
const GAMES_URL = (url) => /\/api\/seasons\/[^/]+\/teams\/[^/]+\/games$/.test(url.pathname);

// `played` finished games, then `upcoming` to come, the club at home in every other one. Margins alternate in size and sign.
function gamesFor(team, opponent, { played = 3, upcoming = 3 } = {}) {
  const tag = (club) => ({ ...club, tvCode: club.tvCode ?? club.abbreviatedName, crestUrl: crest });
  const club = tag(team);
  const rival = tag(opponent);
  const row = (index, isPlayed) => {
    const home = index % 2 === 0;
    const margin = [16, -9, 2, -21, 7][index % 5];
    const winner = margin > 0;
    return {
      gameCode: 9000 + index,
      played: isPlayed,
      phaseCode: "RS",
      phaseName: "Regular Season",
      roundNumber: index + 1,
      scheduledAt: new Date(Date.UTC(2026, isPlayed ? 0 : 11, 1 + (index % 28), 18, 30)).toISOString(),
      localTeam: home ? club : rival,
      roadTeam: home ? rival : club,
      localScore: isPlayed ? (home === winner ? 90 : 90 - Math.abs(margin)) : null,
      roadScore: isPlayed ? (home === winner ? 90 - Math.abs(margin) : 90) : null,
    };
  };
  const games = [...Array.from({ length: played }, (_, i) => row(i, true)), ...Array.from({ length: upcoming }, (_, i) => row(played + i, false))];
  return { games, pagination: { hasMore: false } };
}
const mockGames = (page, payload) => page.route(GAMES_URL, (route) => route.fulfill({ json: payload }));

test("cancelled fixtures get their own panel and never push the latest scores out of the results", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  // Four played games, then ten later fixtures of which the last nine were cancelled.
  const payload = gamesFor(team, rival, { played: 4, upcoming: 10 });
  for (const game of payload.games.slice(5)) game.status = "cancelled";
  await mockGames(page, payload);
  await openTab(page, slug, team.clubCode, "Games");

  const results = section(page, /^Results/);
  await expect(results.getByRole("button", { name: /^All 4$/ })).toBeVisible({ timeout: 30_000 });
  await expect(results.locator("ul > li")).toHaveCount(4);
  await expect(results.getByText("Cancelled", { exact: true })).toHaveCount(0);

  await expect(section(page, /^Upcoming/).locator("ul > li")).toHaveCount(1);
  const cancelled = section(page, /^Cancelled games/);
  await expect(cancelled.getByText("9", { exact: true })).toBeVisible();
  await cancelled.getByRole("button", { name: "Show all 9 games" }).click();
  await expect(cancelled.getByText("Cancelled", { exact: true })).toHaveCount(9);
});

const section = (page, name) => page.locator("section", { has: page.getByRole("heading", { name }) });
const remaining = (page) => page.getByText("Remaining", { exact: true }).locator("xpath=..").locator("span").last();

test("the team page reads its games once and gives every game one place: results, next games or the cancelled panel", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  // Three played, then rounds 4 to 6 unplayed, of which round 5 was cancelled.
  const history = gamesFor(team, rival, { played: 3, upcoming: 3 });
  history.games[4].status = "cancelled";
  const asked = [];
  await page.route(GAMES_URL, (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("status"));
    return route.fulfill({ json: history });
  });

  await page.goto(`/${slug}/teams/${team.clubCode}`);
  const upcoming = section(page, "Upcoming games");
  await expect(upcoming.locator("li")).toHaveCount(2, { timeout: 30_000 });
  await expect(upcoming.getByText("R4", { exact: true })).toBeVisible();
  await expect(upcoming.getByText("R6", { exact: true })).toBeVisible();
  // The header's next game is the first of them: round 4's date.
  await expect(page.locator(".next-chip .sub")).toHaveText(await upcoming.locator("time .sr-only").first().textContent());
  await expect(remaining(page)).toHaveText("2");

  await page.getByRole("tab", { name: "Games", exact: true }).click();
  await expect(section(page, /^Results/).getByRole("button", { name: /^All 3$/ })).toBeVisible({ timeout: 30_000 });
  // This tab opens on the next game itself, so the header does not repeat it.
  await expect(page.locator(".next-chip")).toHaveCount(0);
  const next = section(page, /^Upcoming/);
  await expect(next.locator("ul > li")).toHaveCount(2);
  await expect(next.getByText("R5", { exact: true })).toHaveCount(0);
  const cancelled = section(page, /^Cancelled games/);
  await expect(cancelled.locator("ul > li")).toHaveCount(1);
  await expect(cancelled.getByText("R5", { exact: true })).toBeVisible();
  // One request for the whole season, never a separate scheduled-only one.
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.every((status) => status === null)).toBe(true);
});

test("without the season's status the results and cancelled games stay, Remaining is unknown and the status can be retried", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  const history = gamesFor(team, rival, { played: 3, upcoming: 3 });
  history.games[4].status = "cancelled";
  await mockGames(page, history);
  await page.route(FORMAT_URL, failing);

  await page.goto(`/${slug}/teams/${team.clubCode}`);
  await expect(section(page, "Upcoming games").getByRole("button", { name: "Retry" })).toBeVisible({ timeout: 30_000 });
  await expect(remaining(page)).toHaveText("-");
  await expect(page.locator(".next-chip")).toHaveCount(0);

  await page.getByRole("tab", { name: "Games", exact: true }).click();
  await expect(section(page, /^Results/).getByRole("button", { name: /^All 3$/ })).toBeVisible({ timeout: 30_000 });
  await expect(section(page, /^Cancelled games/).locator("ul > li")).toHaveCount(1);
  const upcoming = section(page, "Upcoming");
  await expect(upcoming.getByText("Could not load the next games.")).toBeVisible();
  // The latest result stands in for the unknown next game until the retry brings it.
  const featured = page.getByRole("region", { name: "Featured game" });
  await expect(featured.getByRole("heading", { name: "Final" })).toBeVisible();
  await page.unroute(FORMAT_URL);
  await upcoming.getByRole("button", { name: "Retry" }).click();
  await expect(section(page, /^Upcoming/).locator("ul > li")).toHaveCount(2);
  await expect(section(page, /^Results/).locator("ul > li")).toHaveCount(3);
});

test("a cancelled season owes no games: its unplayed rows are listed as not played, never as next games", async ({ page }) => {
  const { slug, code, team, rival } = await liveTeam(page);
  // Three played, then three unplayed rows that carry no status of their own, as the 2019-20 season's abandoned rounds do.
  await mockGames(page, gamesFor(team, rival, { played: 3, upcoming: 3 }));
  await mockStatus(page, code, "cancelled");

  await page.goto(`/${slug}/teams/${team.clubCode}`);
  await expect(remaining(page)).toHaveText("0", { timeout: 30_000 });
  await expect(page.locator(".next-chip")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Upcoming games" })).toHaveCount(0);

  await page.getByRole("tab", { name: "Games", exact: true }).click();
  await expect(section(page, /^Results/).getByRole("button", { name: /^All 3$/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: /^Upcoming/ })).toHaveCount(0);
  const notPlayed = section(page, /^Not played/);
  await expect(notPlayed.locator("ul > li")).toHaveCount(3);
  await expect(notPlayed.locator("ul > li").getByText("Not played", { exact: true })).toHaveCount(3);
});

// Stages for the stage tests, whatever the live season has, and the live season format with its status replaced.
const PHASES_URL = (url) => /\/api\/seasons\/[^/]+\/phases$/.test(url.pathname);
const FORMAT_URL = (url) => /\/api\/seasons\/[^/]+\/format$/.test(url.pathname);
const mockPhases = (page, phases) => page.route(PHASES_URL, (route) => route.fulfill({ json: { phases } }));
async function mockStatus(page, code, status) {
  const { format } = await (await page.request.get(`${API}/${code}/format`)).json();
  await page.route(FORMAT_URL, (route) => route.fulfill({ json: { format: { ...format, status } } }));
}
const stageTab = (page, name) => page.getByRole("tablist", { name: "Phase" }).getByRole("tab", { name, exact: true });
const seasonLabel = (code) => {
  const year = Number(code.slice(-4));
  return `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
};

test("the Games tab follows the stage tabs, and every stage tab says so when the club never reached the stage", async ({ page }) => {
  const { slug, code, team, rival } = await liveTeam(page);
  // The club plays the first two stages and has not reached the Final Four in a season still going.
  await mockPhases(page, [{ code: "RS", name: "Regular Season" }, { code: "PO", name: "Playoffs" }, { code: "FF", name: "Final Four" }]);
  await mockStatus(page, code, "inProgress");
  // Five played (the last two in the playoffs: -21 and +7) and two regular-season games to come.
  const payload = gamesFor(team, rival, { played: 5, upcoming: 2 });
  for (const game of payload.games.slice(3, 5)) Object.assign(game, { phaseCode: "PO", phaseName: "Playoffs" });
  await mockGames(page, payload);
  await openTab(page, slug, team.clubCode, "Games");

  const chart = section(page, "Scoring margin");
  await expect(chart.locator("ul > li")).toHaveCount(3, { timeout: 30_000 });
  await expect(chart.locator("dd").first()).toHaveText("2-1");
  await expect(page.getByRole("heading", { name: /^Upcoming/ })).toBeVisible();

  await stageTab(page, "Playoffs").click();
  await expect(chart.locator("ul > li")).toHaveCount(2);
  await expect(chart.locator("dd").first()).toHaveText("1-1");
  await expect(page.getByRole("heading", { name: /^Upcoming/ })).toHaveCount(0);

  await stageTab(page, "Final Four").click();
  const club = team.abbreviatedName ?? team.name ?? team.clubCode;
  const notYet = `${club} hasn't played in the Final Four yet. Only the clubs that qualify play in it.`;
  await expect(page.getByText(notYet)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Scoring margin" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^Results/ })).toHaveCount(0);

  // The same sentence on every tab with the stage strip; the stage stays chosen in the address.
  for (const tab of ["Overview", "Statistics", "Shooting"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await expect(page.getByText(notYet)).toBeVisible();
  }
  // The header's next game is the season's, whatever stage is chosen.
  await expect(page.locator(".next-chip")).toBeVisible();
});

test("a stage the club went past or missed in a finished season says which", async ({ page }) => {
  const { slug, code, team, rival } = await liveTeam(page);
  await mockPhases(page, [{ code: "RS", name: "Regular Season" }, { code: "PI", name: "Play-In" }, { code: "PO", name: "Playoffs" }, { code: "FF", name: "Final Four" }]);
  await mockStatus(page, code, "completed");
  // Straight from the regular season to the playoffs, and out before the Final Four.
  const payload = gamesFor(team, rival, { played: 5, upcoming: 0 });
  for (const game of payload.games.slice(3, 5)) Object.assign(game, { phaseCode: "PO", phaseName: "Playoffs" });
  await mockGames(page, payload);
  await openTab(page, slug, team.clubCode, "Games");
  const club = team.abbreviatedName ?? team.name ?? team.clubCode;

  await stageTab(page, "Play-In").click();
  await expect(page.getByText(`${club} didn't play in the Play-In in ${seasonLabel(code)}.`)).toBeVisible({ timeout: 30_000 });
  await stageTab(page, "Final Four").click();
  await expect(page.getByText(`${club} didn't qualify for the Final Four in ${seasonLabel(code)}.`)).toBeVisible();
});

// ---- The Shooting tab ----

// The tab reads the club's shots for the stage in one request (its own and its opponents').
const SHOTS_URL = (url) => /\/api\/seasons\/[^/]+\/teams\/[^/]+\/shots$/.test(url.pathname);

// One field-goal attempt: `club` is the page's club or its opponent, coordinates are centimetres from the hoop.
const shot = (ordinal, club, actionCode, coordX, coordY, overrides = {}) => ({
  shotOrdinal: ordinal,
  clubCode: club,
  personCode: `${club}-P`,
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

// Attempts for the clubs in every quarter and one overtime, from the zones of the court, some made in a situation.
function shotsFor(clubs, { located = true } = {}) {
  const spots = [[0, 50, "2FGM"], [200, 300, "2FGA"], [-500, 480, "3FGM"], [100, 700, "3FGA"], [-400, 100, "2FGA"], [350, 350, "2FGM"], [650, 150, "3FGM"]];
  const rows = [];
  let ordinal = 1;
  for (const minute of [3, 15, 25, 35, 45]) {
    for (const club of clubs) {
      for (const [index, [x, y, action]] of spots.entries()) {
        rows.push(shot(ordinal++, club, action, located ? x : null, located ? y : null, { minute, fastbreak: index === 0, secondChance: index === 5 }));
      }
    }
  }
  return { shots: rows };
}

const mockShots = (page, payload) => page.route(SHOTS_URL, (route) => route.fulfill({ json: payload }));

const SUMMARY_URL = (url) => /\/teams\/[^/]+\/team-stats$/.test(url.pathname);
const summary = { gamesPlayed: 3, own: { freeThrowsMade: 30, freeThrowsAttempted: 40 }, opponent: { freeThrowsMade: 24, freeThrowsAttempted: 32 } };

async function openShooting(page, { team, rival, slug, payload = shotsFor([team.clubCode, rival.clubCode]) }) {
  await mockGames(page, gamesFor(team, rival, { played: 3, upcoming: 2 }));
  await mockShots(page, payload);
  await openTab(page, slug, team.clubCode, "Shooting");
}

// A side's court with its numbers, by the club's full name, and the controls over both.
const courtOf = (page, side) => page.getByRole("img", { name: new RegExp(`^(Shooting zones|Shot chart), ${side}`) });
const side = (page, name) => page.getByRole("region", { name, exact: true });
const statOf = (region, label) => region.locator("dl > div", { has: region.page().locator("dt", { hasText: new RegExp(`^${label}`) }) }).locator("dd");
const period = (page, name) => page.getByRole("group", { name: "Period" }).getByRole("button", { name, exact: true });
const mode = (page, name) => page.getByRole("tab", { name, exact: true });
const markersOf = (page, name) => courtOf(page, name).locator(".court-marker");
const zoneRow = (page, name) => page.getByRole("table").filter({ hasText: "Restricted area" }).first().getByRole("row", { name: new RegExp(`^${name}`) });

test("the Shooting tab opens on the zones, compares the club with one Opponents side and lists only the club's players", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  await openShooting(page, { team, rival, slug });
  await expect(page.getByRole("heading", { name: `${team.abbreviatedName ?? team.name} vs opponents` })).toBeVisible({ timeout: 30_000 });
  await expect(mode(page, "Shooting zones")).toHaveAttribute("aria-selected", "true");
  await expect(courtOf(page, team.name)).toBeVisible();
  await expect(courtOf(page, "Opponents")).toBeVisible();
  const zones = page.getByRole("table").filter({ hasText: "Restricted area" }).first();
  await expect(zones).toContainText("Opponents");
  await expect(zones).not.toContainText(rival.name);

  const players = section(page, "Each player's shooting");
  await expect(players).toContainText(team.name);
  await expect(players).not.toContainText("Opponents");
  // Given name first, and plain text: the page has no player filter.
  await expect(players.getByRole("rowheader", { name: /AL ONE/ })).toBeVisible();
  await expect(players.getByRole("button")).toHaveCount(0);
  // Made and attempted with the percentage beside them, for all shots and for threes.
  await expect(players.getByRole("row", { name: /AL ONE/ }).locator("td").nth(1)).toHaveText(/^\d+-\d+\(\d+\.\d%\)$/);
});

test("the result filter thins the markers and never the rates, free throws or tables, without another shot request", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  await page.route(SUMMARY_URL, (route) => route.fulfill({ json: summary }));
  let shotRequests = 0;
  page.on("request", (request) => { if (SHOTS_URL(new URL(request.url()))) shotRequests += 1; });
  await openShooting(page, { team, rival, slug });
  await expect(courtOf(page, team.name)).toBeVisible({ timeout: 30_000 });
  const loaded = shotRequests;

  await mode(page, "Shot map").click();
  await period(page, "Q1").click();
  const paint = await zoneRow(page, "Paint total").textContent();
  const expectRates = async (twos, threes) => {
    for (const name of [team.name, "Opponents"]) {
      await expect(statOf(side(page, name), "2PT")).toContainText(twos);
      await expect(statOf(side(page, name), "3PT")).toContainText(threes);
    }
    await expect(statOf(side(page, team.name), "FT")).toContainText("30-40");
    await expect(statOf(side(page, "Opponents"), "FT")).toContainText("24-32");
  };
  await expectRates("2-4", "2-3");
  await expect(markersOf(page, team.name)).toHaveCount(7);

  for (const [result, count] of [["Made", 4], ["Missed", 3]]) {
    await page.getByLabel(/^Result/).selectOption({ label: result });
    for (const name of [team.name, "Opponents"]) {
      await expect(markersOf(page, name)).toHaveCount(count);
      await expect(courtOf(page, name)).toHaveAccessibleName(new RegExp(`: ${count} markers plotted$`));
    }
    await expectRates("2-4", "2-3");
    expect(await zoneRow(page, "Paint total").textContent()).toBe(paint);
  }

  // Every quarter stays in its table, which says so while a period is chosen.
  const quarters = section(page, "Shooting by quarter");
  await expect(quarters.getByRole("rowheader")).toHaveCount(5);
  await expect(quarters).toContainText("not only Q1");

  // Missed fast breaks: nothing to draw, and still the one made two.
  await page.getByLabel("Play context").selectOption({ label: "Fast breaks" });
  await expect(markersOf(page, team.name)).toHaveCount(0);
  await expect(side(page, team.name).getByText("No markers match this result.")).toBeVisible();
  await expectRates("1-1", "No attempts");

  // The zones ignore the map's own choices, and the map has them again on the way back.
  await mode(page, "Shooting zones").click();
  await expect(page.getByLabel(/^Result/)).toHaveCount(0);
  await mode(page, "Shot map").click();
  await expect(page.getByLabel(/^Result/)).toHaveValue("missed");
  expect(shotRequests).toBe(loaded);
});

test("with reduced motion every period can be chosen and left again, and Clear puts back every filter but the view", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { slug, team, rival } = await liveTeam(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openShooting(page, { team, rival, slug });
  await expect(courtOf(page, team.name)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /^Play the periods/ })).toHaveCount(0);

  const twos = statOf(side(page, team.name), "2PT");
  for (const [name, count] of [["OT1", "2-4"], ["Q1", "2-4"], ["All periods", "10-20"]]) {
    await period(page, name).focus();
    await page.keyboard.press("Enter");
    await expect(period(page, name)).toHaveAttribute("aria-pressed", "true");
    await expect(twos).toContainText(count);
  }

  // Closed, Filters names what it hides, without the period that is in plain sight.
  await mode(page, "Shot map").click();
  await period(page, "Q1").click();
  await expect(page.getByRole("button", { name: "Filters", exact: false })).toHaveText(/^Filters\W*$/);
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByLabel("Shot type").selectOption({ label: "3-pointers" });
  await page.getByLabel(/^Result/).selectOption({ label: "Made" });
  await page.getByRole("button", { name: /^Filters · 2/ }).click();
  await expect(page.getByText("3-pointers · Made markers")).toBeVisible();
  await expect(twos).toContainText("No attempts");

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(period(page, "All periods")).toBeFocused();
  await expect(period(page, "All periods")).toHaveAttribute("aria-pressed", "true");
  await expect(twos).toContainText("10-20");
  await expect(markersOf(page, team.name)).toHaveCount(35);
  await expect(mode(page, "Shot map")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);
});

test("playback starts only when asked and a manual choice stops it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const { slug, team, rival } = await liveTeam(page);
  await openShooting(page, { team, rival, slug });
  const play = page.getByRole("button", { name: /^Play the periods/ });
  await expect(play).toBeVisible({ timeout: 30_000 });
  await expect(period(page, "All periods")).toHaveAttribute("aria-pressed", "true");
  await play.click();
  await expect(period(page, "Q1")).toHaveAttribute("aria-pressed", "true");
  await period(page, "Q3").click();
  await expect(play).toBeVisible();
  // Longer than one playback step.
  await page.waitForTimeout(1500);
  await expect(period(page, "Q3")).toHaveAttribute("aria-pressed", "true");
});

test("a side without locations, matching attempts or shots says which, and the other side stays", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  const club = shotsFor([team.clubCode], { located: false }).shots;
  // The opponents took two threes in the first quarter only.
  const opponents = [shot(900, rival.clubCode, "3FGM", 100, 700), shot(901, rival.clubCode, "3FGA", -500, 480)];
  await openShooting(page, { team, rival, slug, payload: { shots: [...club, ...opponents] } });
  await expect(side(page, team.name).getByText("These attempts have no recorded location.")).toBeVisible({ timeout: 30_000 });
  // Attempts without a location still count in the totals.
  await expect(statOf(side(page, team.name), "2PT")).toContainText("10-20");
  await expect(statOf(side(page, "Opponents"), "3PT")).toContainText("50.0%");
  await expect(statOf(side(page, "Opponents"), "2PT")).toContainText("No attempts");
  // One side's two attempts are under the minimum, so nothing is called higher.
  await expect(section(page, "Shooting by quarter").getByText("(higher)")).toHaveCount(0);

  await period(page, "Q2").click();
  await expect(side(page, "Opponents").getByText("No attempts match these filters.")).toBeVisible();
  await expect(statOf(side(page, team.name), "2PT")).toContainText("2-4");
});

test("level sides have no winner and a clear lead has one", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  const payload = shotsFor([team.clubCode, rival.clubCode]);
  await openShooting(page, { team, rival, slug, payload });
  const quarters = section(page, "Shooting by quarter");
  await expect(quarters).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/\((higher|more)\)/)).toHaveCount(0);

  for (const row of payload.shots.filter((item) => item.clubCode === team.clubCode && item.minute === 3)) row.actionCode = row.actionCode.replace("FGA", "FGM");
  await page.reload();
  await expect(quarters.getByRole("row", { name: /^Q1/ }).getByText("(higher)")).toHaveCount(1, { timeout: 30_000 });
});

test("a failed summary leaves both courts in place and free throws come back with Retry", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  let broken = true;
  await page.route(SUMMARY_URL, (route) => (broken ? failing(route) : route.fulfill({ json: summary })));
  await openShooting(page, { team, rival, slug });
  await expect(page.getByText("Could not load free throws.")).toBeVisible({ timeout: 30_000 });
  await expect(statOf(side(page, team.name), "FT")).toContainText("Unavailable");
  await expect(courtOf(page, "Opponents")).toBeVisible();
  broken = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(statOf(side(page, team.name), "FT")).toContainText("30-40");
  await expect(page.getByText("Could not load free throws.")).toHaveCount(0);
});

test("a new stage starts from the default filters", async ({ page }) => {
  const { slug, code, team, rival } = await liveTeam(page);
  await mockPhases(page, [{ code: "RS", name: "Regular Season" }, { code: "PO", name: "Playoffs" }]);
  await mockStatus(page, code, "inProgress");
  const games = gamesFor(team, rival, { played: 4, upcoming: 0 });
  for (const game of games.games.slice(2)) Object.assign(game, { phaseCode: "PO", phaseName: "Playoffs" });
  await mockGames(page, games);
  await mockShots(page, shotsFor([team.clubCode, rival.clubCode]));
  await openTab(page, slug, team.clubCode, "Shooting");
  await stageTab(page, "Regular Season").click();
  await period(page, "Q1").click({ timeout: 30_000 });
  await stageTab(page, "Playoffs").click();
  await expect(period(page, "All periods")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#team-panel").getByText("Playoffs", { exact: true })).toBeVisible();
});
