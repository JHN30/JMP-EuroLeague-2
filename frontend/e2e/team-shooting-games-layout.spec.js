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

  const results = page.locator("section", { has: page.getByRole("heading", { name: "Latest results" }) });
  await expect(results.getByRole("tab", { name: /^All 4$/ })).toBeVisible({ timeout: 30_000 });
  await expect(results.locator("ul > li")).toHaveCount(4);
  await expect(results.getByText("Cancelled", { exact: true })).toHaveCount(0);

  const next = page.locator("section", { has: page.getByRole("heading", { name: "Next games" }) });
  await expect(next.locator("ul > li")).toHaveCount(1);
  const cancelled = page.locator("section", { has: page.getByRole("heading", { name: "Cancelled games" }) });
  await expect(cancelled.getByText("9", { exact: true })).toBeVisible();
  await cancelled.getByRole("button", { name: "Show all 9" }).click();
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
  await expect(upcoming.getByText("Round 4")).toBeVisible();
  await expect(upcoming.getByText("Round 6")).toBeVisible();
  // The header's next game is the first of them: round 4's date.
  await expect(page.locator(".next-chip .sub")).toHaveText(await upcoming.locator("li").first().locator(".muted").last().innerText());
  await expect(remaining(page)).toHaveText("2");

  await page.getByRole("tab", { name: "Games", exact: true }).click();
  await expect(section(page, "Latest results").getByRole("tab", { name: /^All 3$/ })).toBeVisible({ timeout: 30_000 });
  const next = section(page, "Next games");
  await expect(next.locator("ul > li")).toHaveCount(2);
  await expect(next.getByText("Round 5")).toHaveCount(0);
  const cancelled = section(page, "Cancelled games");
  await expect(cancelled.locator("ul > li")).toHaveCount(1);
  await expect(cancelled.getByText("Round 5")).toBeVisible();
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
  await expect(section(page, "Latest results").getByRole("tab", { name: /^All 3$/ })).toBeVisible({ timeout: 30_000 });
  await expect(section(page, "Cancelled games").locator("ul > li")).toHaveCount(1);
  await expect(page.getByText("Could not load the next games.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" }).first()).toBeVisible();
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
  await expect(section(page, "Latest results").getByRole("tab", { name: /^All 3$/ })).toBeVisible({ timeout: 30_000 });
  await expect(section(page, "Next games").getByText("No games left to play.")).toBeVisible();
  const notPlayed = section(page, "Not played");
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

  const strip = page.locator("section", { has: page.getByRole("heading", { name: "How the games went" }) });
  const chip = page.locator(".next-chip");
  await expect(strip.locator("ul > li")).toHaveCount(3, { timeout: 30_000 });
  await expect(strip.locator(".stat-badge:visible").first()).toHaveText("2-1");
  await expect(page.getByRole("heading", { name: "Next games" })).toBeVisible();
  const chipText = await chip.textContent();

  await stageTab(page, "Playoffs").click();
  await expect(strip.locator("ul > li")).toHaveCount(2);
  await expect(strip.locator(".stat-badge:visible").first()).toHaveText("1-1");
  await expect(page.getByText("No games left to play.")).toBeVisible();

  await stageTab(page, "Final Four").click();
  const club = team.abbreviatedName ?? team.name ?? team.clubCode;
  const notYet = `${club} hasn't played in the Final Four yet. Only the clubs that qualify play in it.`;
  await expect(page.getByText(notYet)).toBeVisible();
  await expect(page.getByRole("heading", { name: "How the games went" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Latest results" })).toHaveCount(0);
  // The header's next game is the season's, whatever stage is chosen.
  await expect(chip).toHaveText(chipText);

  // The same sentence on every tab with the stage strip; the stage stays chosen in the address.
  for (const tab of ["Overview", "Statistics", "Shooting"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await expect(page.getByText(notYet)).toBeVisible();
  }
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

async function openShooting(page, { team, rival, slug, payload = shotsFor([team.clubCode, rival.clubCode]) }) {
  await mockGames(page, gamesFor(team, rival, { played: 3, upcoming: 2 }));
  await mockShots(page, payload);
  await openTab(page, slug, team.clubCode, "Shooting");
}

// The studio's two courts: the club's and the opponents', labelled by side.
const courtOf = (page, side) => page.getByRole("img", { name: new RegExp(`^(Shooting zones|Shot chart), ${side}`) });
const courtPanels = (page) => page.locator("#shooting-presentation-panel .grid > .panel");
const headerValue = (panel, label) => panel.locator("p.eyebrow", { hasText: new RegExp(`^${label}`) }).locator("xpath=following-sibling::p[1]");

test("the Shooting tab is the shooting studio: the club and its opponents side by side, opening on the zones", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  await openShooting(page, { team, rival, slug });
  const name = team.abbreviatedName ?? team.name;
  await expect(page.getByRole("heading", { name: `${name} and its opponents, Regular Season` })).toBeVisible({ timeout: 30_000 });
  // Opens on the zones; the shot map is the other tab.
  await expect(page.getByRole("tab", { name: "Shooting zones" })).toHaveAttribute("aria-selected", "true");
  await expect(courtOf(page, team.name)).toBeVisible();
  await expect(courtOf(page, "Opponents")).toBeVisible();
  // Every opponent is one side: the zone and quarter tables compare the club with "Opponents", never the rival by name.
  await expect(page.locator("table", { hasText: "Restricted area" }).first()).toContainText("Opponents");
  await expect(page.locator("table", { hasText: "Restricted area" }).first()).not.toContainText(rival.name);
  // The player table is the club's only.
  const playerSection = page.locator("section", { has: page.getByRole("heading", { name: "Each player's shooting" }) });
  await expect(playerSection).toContainText(team.name);
  await expect(playerSection).not.toContainText("Opponents");

});

test("the studio's filters narrow both courts, with no player filter, and free throws come from the stage's totals", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  await page.setViewportSize({ width: 1440, height: HEIGHT });
  await openShooting(page, { team, rival, slug });
  await expect(courtOf(page, team.name)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Shot map" }).click();
  const [clubPanel, opponentsPanel] = [courtPanels(page).first(), courtPanels(page).last()];

  // Both courts are whole teams: no player list for either side, and the player table's names pick nothing.
  await expect(page.getByLabel(/ player$/)).toHaveCount(0);
  const playerSection = page.locator("section", { has: page.getByRole("heading", { name: "Each player's shooting" }) });
  await expect(playerSection.getByText("ONE, AL")).toBeVisible();
  await expect(playerSection.getByRole("button")).toHaveCount(0);
  await expect(playerSection).not.toContainText("Choose a player");

  // FT is the stage total for each side (or the missing mark when the live summary has none).
  for (const panel of [clubPanel, opponentsPanel]) {
    await expect(headerValue(panel, "FT")).toHaveText(/^(\d+-\d+ \(\d+\.\d%\)|—)$/);
  }

  // The period and play-context filters narrow both courts.
  const opponentsBefore = await headerValue(opponentsPanel, "2PT").textContent();
  await page.getByLabel("Period").selectOption({ label: "Q1" });
  await expect.poll(() => headerValue(opponentsPanel, "2PT").textContent()).not.toBe(opponentsBefore);
  await page.getByLabel("Play context").selectOption({ label: "Fast breaks" });
  // The mocked stage answer has one made fast-break two per side in the first quarter.
  await expect(headerValue(opponentsPanel, "2PT")).toHaveText(/^1-1 /);
});
