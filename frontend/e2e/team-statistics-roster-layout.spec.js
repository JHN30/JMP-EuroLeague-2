import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

// The team page's Statistics and Roster tabs.
const API = "http://localhost:3000/api/seasons";
async function liveTeam(page) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  const { teams } = await (await page.request.get(`${API}/${code}/teams`)).json();
  // The club with the longest abbreviated name, whose heading is the one that does not fit.
  const team = [...teams].sort((a, b) => (b.abbreviatedName ?? "").length - (a.abbreviatedName ?? "").length)[0];
  return { slug, code, team };
}

async function openTab(page, slug, clubCode, tab) {
  await page.goto(`/${slug}/teams/${clubCode}`);
  await page.getByRole("tab", { name: tab, exact: true }).click();
}

const SUMMARY = (url) => /\/api\/seasons\/[^/]+\/teams\/[^/]+\/team-stats$/.test(url.pathname);
const failing = (route) => route.fulfill({ status: 500, json: { error: "Mocked failure" } });

// In page order: the left column from 1280px (Scoring, Efficiency), then the right.
const STAT_GROUP_TITLES = ["Scoring", "Efficiency", "Rebounding", "Playmaking", "Defense and fouls", "Scoring context"];
const statGroup = (page, title) => page.locator(`#team-panel section[aria-label="${title}"]`);
// A row by its stat name; a name with a hover tip also carries the tip for screen readers, in brackets.
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const statRow = (page, title, label) =>
  statGroup(page, title).locator("tbody tr", { has: page.getByText(new RegExp(`^${escapeRegExp(label)}( \\(.*\\))?$`)) });

test("the Statistics tab has every group, the new rows with ranks, and style ranks without colour", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await openTab(page, slug, team.clubCode, "Statistics");
  await expect(statGroup(page, "Scoring")).toBeVisible({ timeout: 30_000 });
  for (const title of STAT_GROUP_TITLES) await expect(statGroup(page, title)).toBeVisible();

  // A row from each group, each with the club's rank once the league ranks are in.
  const samples = [
    ["Scoring", "Field goals attempted"],
    ["Scoring", "3PT made"],
    ["Rebounding", "Off. rebound %"],
    ["Playmaking", "Assist ratio"],
    ["Defense and fouls", "Fouls drawn"],
    ["Efficiency", "3PT attempt rate"],
    ["Scoring context", "PIR"],
  ];
  for (const [title, label] of samples) {
    await expect(statRow(page, title, label)).toHaveCount(1);
    await expect(statRow(page, title, label).locator("td:last-child span")).toHaveText(/^\d+(st|nd|rd|th)$/);
  }
  // Style rows never take the green or red tier colour; across the tab, rows with a direction do (a club is rarely mid-table
  // on every number).
  const rankClass = (title, label) => statRow(page, title, label).locator("td:last-child span").getAttribute("class");
  for (const label of ["3PT attempt rate", "Points from 2s", "Points from 3s", "Points from free throws"]) {
    expect(await rankClass("Efficiency", label)).not.toMatch(/text-(success|error)/);
  }
  const coloured = await page.locator("#team-panel section[aria-label] tbody td:last-child span").evaluateAll((els) =>
    els.filter((el) => /text-(success|error)/.test(el.className)).length,
  );
  expect(coloured).toBeGreaterThan(0);

});

test("without shot splits the fast-break, second-chance, off-turnover and assisted rows are left out, and partial ones are explained", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await page.setViewportSize({ width: 1440, height: HEIGHT });
  const splitKeys = ["splitGames", "contextGames", "fastBreakPoints", "secondChancePoints", "pointsOffTurnoverPoints", "splitFieldGoalsMade", "assistedFieldGoals"];
  const withSplits = (override) => async (route) => {
    const body = await (await route.fetch()).json();
    for (const side of ["own", "opponent"]) Object.assign(body[side], override(body[side]));
    await route.fulfill({ json: body });
  };

  await page.route(SUMMARY, withSplits(() => Object.fromEntries(splitKeys.map((key) => [key, null]))));
  await openTab(page, slug, team.clubCode, "Statistics");
  await expect(statGroup(page, "Scoring")).toBeVisible({ timeout: 30_000 });
  for (const label of ["Fast-break points", "Second-chance points", "Points off turnovers"]) await expect(statRow(page, "Scoring context", label)).toHaveCount(0);
  await expect(statRow(page, "Playmaking", "Assisted FG %")).toHaveCount(0);
  await expect(statRow(page, "Scoring context", "PIR")).toHaveCount(1);

  // Points recorded in half the split games: the rows show, and the footnote says how many games they cover.
  await page.unroute(SUMMARY);
  await page.route(SUMMARY, withSplits((side) => ({ splitGames: 10, contextGames: 5, fastBreakPoints: side.fastBreakPoints ?? 40 })));
  await openTab(page, slug, team.clubCode, "Statistics");
  await expect(statRow(page, "Scoring context", "Fast-break points")).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByText("averaged over the 5 games that recorded them", { exact: false })).toBeVisible();
  // Recorded in fewer than half: left out.
  await page.unroute(SUMMARY);
  await page.route(SUMMARY, withSplits(() => ({ splitGames: 10, contextGames: 1 })));
  await openTab(page, slug, team.clubCode, "Statistics");
  await expect(statGroup(page, "Scoring")).toBeVisible({ timeout: 30_000 });
  await expect(statRow(page, "Scoring context", "Fast-break points")).toHaveCount(0);
});

test("Statistics highlights distinct ranks and keeps a readable comparison on phones", async ({ page }) => {
  await page.goto("/2026/teams/PAR?tab=statistics");
  const highlights = page.locator(".stat-highlights");
  await expect(highlights).toHaveCount(2);
  await expect(highlights.first().locator("dt")).toHaveCount(3);
  await expect(highlights.last().locator("dt")).toHaveCount(3);
  const labels = await highlights.locator("dt").allTextContents();
  expect(new Set(labels).size).toBe(6);

  for (const width of [1440, 1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: HEIGHT });
    await page.evaluate(() => document.fonts.ready);
    const fits = await page.locator(".team-statistics").evaluate(root =>
      [...root.querySelectorAll("td, th, dd, table"), root].every(el => el.scrollWidth <= el.clientWidth + 1));
    expect(fits, `No clipped statistics at ${width}px`).toBe(true);
  }
});

test("Statistics still compares clubs when ranks fail, then restores ranks on retry", async ({ page }) => {
  const league = "**/seasons/2026/team-stats?*";
  await page.route(league, failing);
  await page.goto("/2026/teams/PAR?tab=statistics");
  await expect(page.getByText("Could not load league ranks.")).toBeVisible({ timeout: 15_000 });
  const cells = statRow(page, "Scoring", "Points").locator("td");
  await expect(cells.first()).toHaveText(/^\d+\.\d$/);
  await expect(cells.last()).toHaveText("—");
  await page.unroute(league);
  await page.locator(".team-statistics").getByRole("button", { name: "Retry" }).click();
  await expect(cells.last()).toHaveText(/^\d+(st|nd|rd|th)$/);
});

const rosterParts = (page) => ({
  cards: page.locator("#team-roster-panel a.roster-card"),
  notPlayed: page.getByRole("region", { name: "No appearances" }).getByRole("link"),
});

test("the roster table writes names without the comma and games played as whole numbers", async ({ page }) => {
  const { slug, code, team } = await liveTeam(page);
  await openTab(page, slug, team.clubCode, "Roster");
  await expect(rosterParts(page).cards.first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  const box = page.locator("#team-roster-panel .panel");
  const links = box.locator("tbody th a");
  await expect(links.first()).toBeVisible({ timeout: 30_000 });

  // The names as stored ("Surname, Given"), to compare with.
  const { registrations } = await (await page.request.get(`${API}/${code}/teams/${team.clubCode}/roster?limit=100`)).json();
  const feedNames = registrations.filter((entry) => entry.player?.name).map((entry) => entry.player.name);
  expect(feedNames.length).toBeGreaterThan(5);
  // The full name reads given name first ("Alston Jr., Alan" is "Alan Alston Jr."); the last name is what comes before the comma.
  const fullName = (name) => {
    const [last, first = ""] = name.split(",").map((part) => part.trim());
    return `${first} ${last}`.trim();
  };

  // Every player's link is titled by the full name, given name first, with no comma.
  const names = await links.evaluateAll((els) => els.map((el) => el.getAttribute("title")));
  for (const name of names) expect(name).not.toContain(",");
  expect(new Set(names)).toEqual(new Set(feedNames.map(fullName)));

  // Games played is a whole number ("3", not "3.0").
  const gamesPlayed = await box.evaluate((el) => {
    // A header reads its short name, then its full name for screen readers ("GP (Games played)").
    const column = [...el.querySelectorAll("thead th")].findIndex((th) => th.textContent.trim().startsWith("GP ("));
    return [...el.querySelectorAll("tbody tr")].map((row) => row.children[column].textContent.trim());
  });
  expect(gamesPlayed.length).toBeGreaterThan(5);
  for (const value of gamesPlayed) expect(value).toMatch(/^(\d+|—)$/);
});

test("roster keeps scores and controls in view at double text size and pins the player during a swipe", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: HEIGHT });
  await page.goto("/2026/teams/PAR?tab=roster");
  await expect(rosterParts(page).cards.first()).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  const fits = () => page.locator("#team-roster-panel").evaluate(el => el.scrollWidth <= el.clientWidth + 1);
  expect(await fits()).toBe(true);
  expect(await page.locator(".roster-card dd").evaluateAll(nodes => nodes.every(el => el.scrollWidth <= el.clientWidth + 1))).toBe(true);
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  const table = page.getByRole("region", { name: "Player statistics" });
  await expect(table).toBeVisible();
  expect(await fits()).toBe(true);
  const pinned = await table.evaluate(el => {
    const cell = el.querySelector("tbody th");
    const left = cell.getBoundingClientRect().left;
    el.scrollLeft = el.scrollWidth;
    return el.scrollLeft > 0 && Math.abs(cell.getBoundingClientRect().left - left) < 1;
  });
  expect(pinned).toBe(true);
});

// Mocked rosters: the shape of the real answers, with the awkward cases in them.
const player = (personKey, name, extra = {}) => ({
  registrationKey: `k-${personKey}`,
  personKey,
  roleCode: "J",
  active: true,
  dorsal: "7",
  positionName: "Forward",
  player: { personKey, name, countryCode: "GRE", heightCm: 201 },
  ...extra,
});
const ROSTER = (list) => (route) => route.fulfill({ json: { registrations: list, pagination: { hasMore: false } } });
const ROSTER_URL = (url) => /\/api\/seasons\/[^/]+\/teams\/[^/]+\/roster$/.test(url.pathname);
const STATS_URL = (url) => /\/api\/seasons\/[^/]+\/season-stats$/.test(url.pathname);
const COACHES_URL = (url) => /\/api\/seasons\/[^/]+\/teams\/[^/]+\/coaches$/.test(url.pathname);

test("awkward rosters: a long name, no number, no games and a former player", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  const LONG = "MILLER-MCINTYRE-WHITAKER-ALEXANDROPOULOS, CODI-JEREMIAH";
  await page.route(
    ROSTER_URL,
    ROSTER([
      player("p1", LONG),
      player("p2", "NO NUMBER, NED", { dorsal: null }),
      player("p3", "Bench, Ben"),
      player("p4", "Former, Frank", { active: false }),
      player("p5", "ONENAME"),
    ]),
  );
  await page.route(STATS_URL, (route) =>
    route.fulfill({
      json: {
        players: [
          { clubCode: team.clubCode, personKey: "p1", playerName: LONG, qualified: true, playerAge: 25, traditional: { gamesPlayed: 10, minutesPlayed: 15, pointsScored: 12.5, totalRebounds: 4, assists: 3, pir: 11 } },
          { clubCode: team.clubCode, personKey: "p2", playerName: "NO NUMBER, NED", qualified: true, traditional: { gamesPlayed: 3, minutesPlayed: 10, pointsScored: 2, totalRebounds: null, assists: 0, pir: 1 } },
        ],
        pagination: { hasMore: false },
      },
    }),
  );
  await page.route(COACHES_URL, failing);
  await openTab(page, slug, team.clubCode, "Roster");
  const { cards, notPlayed } = rosterParts(page);
  // The three without games still link to their profiles in a separate list.
  await expect(cards).toHaveCount(2, { timeout: 30_000 });
  // The coaches failing leaves the players, and no coaching section.
  await expect(page.locator("section[aria-label='Coaching staff']")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "No appearances 3" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Squad" })).toHaveAttribute("aria-selected", "true");
  await expect(notPlayed).toHaveText(["Ben Bench", "Frank Former", /^Onename$/i]);
  await expect(notPlayed.first()).toHaveAttribute("href", /\/players\/ben-bench-p3$/);
  await expect(cards.first().locator("dt")).toHaveText(["PTS", "REB", "AST"]);
  await expect(cards.first().locator("dd")).toHaveText(["12.5", "4.0", "3.0"]);
  await expect(cards.last().locator("dd")).toHaveText(["2.0", "—", "0.0"]);
  await expect(cards.last()).not.toContainText("#");
  await expect(cards.first().locator("svg")).toBeVisible();
  await expect(page.getByRole("region", { name: "No appearances" })).toContainText("Forward · Former");
  for (const width of [320, 390, 640, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: HEIGHT });
    const fits = await cards.evaluateAll((links) => links.every((link) => {
      const labels = [...link.querySelectorAll("dt")];
      return labels.every((label) => label.offsetTop === labels[0].offsetTop) &&
        [link, ...link.querySelectorAll("h3, dl, dt, dd")].every((el) => el.scrollWidth <= el.clientWidth + 1);
    }));
    expect(fits, `No clipped players or wrapped stats at ${width}px`).toBe(true);
  }


  await page.getByRole("tab", { name: "Table", exact: true }).click();
  const rows = page.locator("#team-roster-panel tbody tr");
  await expect(rows).toHaveCount(5);
  await expect(page.locator("#team-roster-panel tbody th span", { hasText: "Forward · Former" })).toBeVisible();
  await expect(page.getByRole("link", { name: "CODI-JEREMIAH MILLER-MCINTYRE-WHITAKER-ALEXANDROPOULOS" })).toHaveCount(1);
  // Position stays with the name. Every number is missing for a player without games.
  await expect(rows.filter({ hasText: "BENCH" }).getByRole("rowheader")).toContainText("#7 · Forward");
  const benchCells = await rows.filter({ hasText: "BENCH" }).locator("td").allTextContents();
  expect(benchCells.every((text) => text.trim() === "—")).toBe(true);
});

const PLAYERS_ADVANCED_URL = (url) => /\/api\/seasons\/[^/]+\/teams\/[^/]+\/players-advanced$/.test(url.pathname);
const tableHeaders = (page) =>
  page.locator("#team-roster-panel thead th").evaluateAll((els) => els.map((el) => (el.querySelector("button")?.childNodes[0]?.textContent ?? el.textContent).trim()));
const chooseGroup = (page, label) => page.getByRole("combobox", { name: "Stat group" }).selectOption({ label });

test("the roster table has every group of numbers, sorts both ways, and loads totals and advanced figures when chosen", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await page.setViewportSize({ width: 1440, height: HEIGHT });
  const requests = { totals: 0, advanced: 0 };
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (STATS_URL(url) && url.searchParams.get("mode") === "accumulated") requests.totals += 1;
    if (PLAYERS_ADVANCED_URL(url)) requests.advanced += 1;
  });
  await openTab(page, slug, team.clubCode, "Roster");
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  await expect(page.locator("#team-roster-panel tbody tr").first()).toBeVisible({ timeout: 30_000 });
  // Neither the totals nor the advanced figures load until they are chosen.
  expect(requests).toEqual({ totals: 0, advanced: 0 });

  const groups = {
    Traditional: {
      Overview: ["Player", "GP", "GS", "MIN", "PTS", "REB", "AST", "STL", "BLK", "TO", "PIR"],
      Scoring: ["Player", "PTS", "2PM", "2PA", "2P%", "3PM", "3PA", "3P%", "FTM", "FTA", "FT%"],
      Rebounding: ["Player", "OREB", "DREB", "REB"],
      Playmaking: ["Player", "AST", "TO", "AST/TO", "FD"],
      Defense: ["Player", "STL", "BLK", "BLKA", "PF"],
      Record: ["Player", "GP", "W", "L", "Win%", "DD", "TD"],
    },
    Advanced: {
      Efficiency: ["Player", "eFG%", "TS%", "FTr", "USG%", "PER", "GmSc", "PIE"],
      "Shot profile": ["Player", "2PT rate", "3PT rate", "PTS 2s", "PTS 3s", "PTS FT", "Team 2PA", "Team 3PA", "Team FTA", "Team 2PM", "Team 3PM", "Team FTM", "2PA ratio", "3PA ratio"],
      Rebounding: ["Player", "OREB%", "DREB%", "REB%"],
      Playmaking: ["Player", "AST%", "AST ratio", "TOV%", "TO ratio", "AST/TO"],
      Defense: ["Player", "STL%", "BLK%", "DREB%", "DWS", "RAPM D"],
      "Per 100": ["Player", "PTS", "REB", "AST", "STL", "BLK", "TO", "Poss"],
      Impact: ["Player", "WS", "OWS", "DWS", "WS/40", "On", "Off", "On/off", "RAPM", "RAPM O"],
    },
  };
  for (const [level, levelGroups] of Object.entries(groups)) {
    for (const [name, headers] of Object.entries(levelGroups)) {
      await chooseGroup(page, `${level} · ${name}`);
      await expect.poll(() => tableHeaders(page)).toEqual(headers);
    }
  }
  // Requested once chosen (a busy server can make the client retry, so at least once).
  expect(requests.advanced).toBeGreaterThan(0);
  // Real numbers in the advanced columns once loaded.
  await chooseGroup(page, "Advanced · Impact");
  await expect
    .poll(() => page.locator("#team-roster-panel tbody tr").evaluateAll((rows) => rows.some((row) => /^-?\d+\.\d{2}$/.test(row.children[1].textContent.trim()))))
    .toBe(true);

  // Sorting: most first, then reversed, with aria-sort on the header; players without the number stay at the bottom.
  const header = page.locator("#team-roster-panel thead th", { has: page.getByRole("button", { name: /^WS \(/ }) });
  const column = async () =>
    (await page.locator("#team-roster-panel tbody tr").evaluateAll((rows) => rows.map((row) => row.children[1].textContent.trim()))).filter((text) => text !== "—").map(Number);
  await expect(header).toHaveAttribute("aria-sort", "descending");
  const down = await column();
  expect(down).toEqual([...down].sort((a, b) => b - a));
  await header.getByRole("button").click();
  await expect(header).toHaveAttribute("aria-sort", "ascending");
  const up = await column();
  expect(up).toEqual([...up].sort((a, b) => a - b));
  const last = await page.locator("#team-roster-panel tbody tr").last().locator("td").first().textContent();
  if (up.length < (await page.locator("#team-roster-panel tbody tr").count())) expect(last.trim()).toBe("—");
  // A fewest-first column sorts the fewest first on its first click.
  await chooseGroup(page, "Traditional · Overview");
  const turnovers = page.locator("#team-roster-panel thead th", { has: page.getByRole("button", { name: /^TO \(/ }) });
  await turnovers.getByRole("button").click();
  await expect(turnovers).toHaveAttribute("aria-sort", "ascending");

  // Totals load when chosen, as whole numbers.
  await page.getByRole("button", { name: "Totals", exact: true }).click();
  await expect.poll(() => requests.totals).toBeGreaterThan(0);
  // Player, GP, GS, MIN, then PTS.
  await expect
    .poll(() => page.locator("#team-roster-panel tbody tr").evaluateAll((rows) => rows.map((row) => row.children[4].textContent.trim())))
    .toEqual(expect.arrayContaining([expect.stringMatching(/^\d+$/)]));
  const points = await page.locator("#team-roster-panel tbody tr").evaluateAll((rows) => rows.map((row) => row.children[4].textContent.trim()));
  for (const value of points) expect(value).toMatch(/^(\d+|—)$/);
});

test("the roster table shows an error with Retry when the advanced figures fail, and keeps the league's numbers", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await page.setViewportSize({ width: 390, height: HEIGHT });
  await page.route(PLAYERS_ADVANCED_URL, failing);
  await openTab(page, slug, team.clubCode, "Roster");
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  await expect(page.locator("#team-roster-panel tbody tr").first()).toBeVisible({ timeout: 30_000 });
  await chooseGroup(page, "Advanced · Efficiency");
  await expect(page.getByText("Could not load the advanced figures.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /retry/i })).toBeVisible();
  // eFG% and TS% come from the league's feed and still show; usage waits on the failed request and shows the missing mark.
  const efg = await page.locator("#team-roster-panel tbody tr").evaluateAll((rows) => rows.map((row) => row.children[1].textContent.trim()));
  expect(efg.some((text) => /%$/.test(text))).toBe(true);
  const usage = await page.locator("#team-roster-panel tbody tr").evaluateAll((rows) => rows.map((row) => row.children[4].textContent.trim()));
  expect(usage.every((text) => text === "—")).toBe(true);
});

test("a player who also played for another club is in the roster's numbers, and the table says so", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await page.setViewportSize({ width: 1024, height: HEIGHT });
  await page.route(ROSTER_URL, ROSTER([player("t1", "TRADED, TOM"), player("t2", "STAYED, SAM")]));
  await page.route(STATS_URL, (route) =>
    route.fulfill({
      json: {
        players: [
          { clubCode: `OTH;${team.clubCode}`, personKey: "t1", playerName: "TRADED, TOM", qualified: true, traditional: { gamesPlayed: 20, minutesPlayed: 600, pointsScored: 8 } },
          { clubCode: team.clubCode, personKey: "t2", playerName: "STAYED, SAM", qualified: true, traditional: { gamesPlayed: 12, minutesPlayed: 300, pointsScored: 4 } },
        ],
        pagination: { hasMore: false },
      },
    }),
  );
  await openTab(page, slug, team.clubCode, "Roster");
  // Both have played. Only the transferred player has season numbers for multiple clubs.
  await expect(rosterParts(page).cards).toHaveCount(2, { timeout: 30_000 });
  await expect(page.getByRole("region", { name: "No appearances" })).toHaveCount(0);
  await expect(rosterParts(page).cards.filter({ hasText: "All clubs" })).toHaveCount(1);
  await expect(rosterParts(page).cards.filter({ hasText: "All clubs" })).toContainText("TRADED");
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  await expect(page.locator("#team-roster-panel tbody tr", { hasText: "TRADED" }).locator("td").first()).toHaveText("20");
  await expect(page.getByText(/Tom Traded also played for another club this season/i)).toBeVisible();
});
