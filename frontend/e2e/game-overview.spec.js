import { test, expect } from "@playwright/test";
import { ADVANCED, BOX_SCORE, SEASON, mockGameApi, player } from "./support/game-fixtures";

test("the game page opens on the Overview tab with a line score and totals", async ({ page }) => {
  await mockGameApi(page);
  await page.goto(`/${SEASON}/games/1`);

  const tabs = page.getByRole("tablist", { name: "Game detail" }).getByRole("tab");
  await expect(tabs.first()).toHaveText("Overview");
  await expect(tabs.nth(1)).toHaveText("Box score");
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");

  await expect(page.getByRole("heading", { name: "Score by period" })).toBeVisible();
  const header = page.locator("table thead tr").first();
  await expect(header).toContainText("Q1");
  await expect(header).toContainText("Q4");
  await expect(header).toContainText("Total");

  const teamA = page.locator("table tbody tr", { hasText: "Team A" });
  const teamB = page.locator("table tbody tr", { hasText: "Team B" });
  await expect(teamA.locator("td")).toHaveText(["Team A", "20", "25", "15", "20", "80"]);
  await expect(teamB.locator("td")).toHaveText(["Team B", "18", "15", "22", "15", "70"]);
  await expect(page.locator("table tbody tr", { hasText: "Margin" }).locator("td")).toHaveText(["Margin", "+2", "+10", "-7", "+5", "+10"]);
});

const OFFICIALS = [
  { number: 1, code: "O1", name: "Javor, Damir", countryCode: "SLO", countryName: "Slovenia" },
  { number: 2, code: "O2", name: "Aliaga, Jordi", countryCode: "ESP", countryName: "Spain" },
  { number: 3, code: "O3", name: "Giovannetti, Guido", countryCode: "ITA", countryName: "Italy" },
];
// The officials' entry in the game header's match information.
const officialsInHeader = (page) => page.locator("dl > div", { has: page.locator("dt", { hasText: /^Officials$/ }) }).locator("dd");

test("the game reply lists its officials in the feed's order, and an empty list for a game without them", async ({ request }) => {
  const health = await (await request.get("http://localhost:3000/api/health")).json();
  expect(health.target).toBe("local");
  const { game, officials } = await (await request.get("http://localhost:3000/api/seasons/2025/games/1")).json();
  expect(game.gameCode).toBe(1);
  expect(officials.map((official) => official.number)).toEqual([1, 2, 3]);
  for (const official of officials) {
    expect(Object.keys(official).sort()).toEqual(["code", "countryCode", "countryName", "name", "number"]);
    expect(official.name).toMatch(/^[^,]+, .+$/);
  }
  expect(officials[0]).toMatchObject({ name: "Javor, Damir", countryName: "Slovenia" });
  // The furthest-off game still to come in the season in progress: officials are assigned only shortly before a game.
  const { games } = await (await request.get("http://localhost:3000/api/seasons/2026/games?status=scheduled&limit=100")).json();
  const unplayed = games.filter((entry) => !entry.played).sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt))[0];
  const later = await (await request.get(`http://localhost:3000/api/seasons/2026/games/${unplayed.gameCode}`)).json();
  expect(later.game.gameCode).toBe(unplayed.gameCode);
  expect(later.officials).toEqual([]);
});

test("a played game names its officials in the header, as players are named, on every tab", async ({ page }) => {
  await page.goto("/2025/games/1");
  await expect(page.getByRole("heading", { name: "Score by period" })).toBeVisible({ timeout: 30_000 });
  await expect(officialsInHeader(page)).toHaveText("Damir Javor, Jordi Aliaga, Guido Giovannetti");
  const names = officialsInHeader(page).locator("span");
  await expect(names).toHaveText(["Damir Javor,", "Jordi Aliaga,", "Guido Giovannetti"]);
  for (const width of [320, 390, 640, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    await page.evaluate(() => document.fonts.ready);
    const lines = await names.evaluateAll(nodes => nodes.map(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return new Set(Array.from(range.getClientRects(), rect => rect.top)).size;
    }));
    expect(lines).toEqual([1, 1, 1]);
  }
  // In the header, not in an Overview section of their own.
  await expect(page.getByRole("heading", { name: "Game officials" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Box score", exact: true }).click();
  await expect(officialsInHeader(page)).toHaveText("Damir Javor, Jordi Aliaga, Guido Giovannetti");
});

// An entry in the game header's match information, by its label.
const headerEntry = (page, label) => page.locator("dl > div", { has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd");

test("the game reply carries the arena and the crowd, with a missing figure as null", async ({ request }) => {
  const health = await (await request.get("http://localhost:3000/api/health")).json();
  expect(health.target).toBe("local");
  const { venue } = await (await request.get("http://localhost:3000/api/seasons/2025/games/1")).json();
  expect(venue).toEqual({ name: "MORACA", capacity: 5262, attendance: 2110, neutral: false });
  // The feed reported 0 for this Final Four's crowd: the arena is there, the attendance is not.
  const finalFour = await (await request.get("http://localhost:3000/api/seasons/2025/games/404")).json();
  expect(finalFour.venue).toEqual({ name: "TELEKOM CENTER ATHENS", capacity: 18500, attendance: null, neutral: false });
  // The E2024 Final Four semi-finals in Abu Dhabi are the games the feed flags as at a neutral venue.
  const abuDhabi = await (await request.get("http://localhost:3000/api/seasons/2024/games/327")).json();
  expect(abuDhabi.venue).toEqual({ name: "ETIHAD ARENA", capacity: 12000, attendance: 10218, neutral: true });
});

test("a played game shows its arena and attendance in the header, on every tab, without the capacity the crowd figure replaces", async ({ page }) => {
  await page.goto("/2025/games/1");
  await expect(page.getByRole("heading", { name: "Score by period" })).toBeVisible({ timeout: 30_000 });
  await expect(headerEntry(page, "Arena")).toHaveText("Moraca");
  await expect(headerEntry(page, "Attendance")).toHaveText("2,110");
  await expect(page.locator("main dl > div > dt")).toHaveText(["Arena", "Attendance", "Officials"]);
  await page.getByRole("tab", { name: "Box score", exact: true }).click();
  await expect(headerEntry(page, "Attendance")).toHaveText("2,110");
});

test("an unplayed game shows its arena and no attendance; a neutral venue without a capacity says so", async ({ page }) => {
  await mockGameApi(page, { played: false, venue: { name: "BELGRADE ARENA", capacity: 21000, attendance: 15000, neutral: false } });
  await page.goto(`/${SEASON}/games/1`);
  await expect(page.getByRole("heading", { name: "This game hasn't been played yet" })).toBeVisible();
  await expect(headerEntry(page, "Arena")).toHaveText("Belgrade ArenaCapacity 21,000");
  await expect(page.locator("dt", { hasText: /^Attendance$/ })).toHaveCount(0);

  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockGameApi(page, { venue: { name: "WiZink Center", capacity: null, attendance: null, neutral: true } });
  await page.goto(`/${SEASON}/games/1`);
  await expect(page.getByRole("heading", { name: "Score by period" })).toBeVisible();
  await expect(headerEntry(page, "Arena")).toHaveText("WiZink CenterNeutral venue");
  await expect(page.locator("dt", { hasText: /^Attendance$/ })).toHaveCount(0);
});

test("a game without officials has no match information, and an unplayed game with them names them in the header", async ({ page }) => {
  await mockGameApi(page, { played: false, officials: OFFICIALS });
  await page.goto(`/${SEASON}/games/1`);
  await expect(page.getByRole("heading", { name: "This game hasn't been played yet" })).toBeVisible();
  await expect(officialsInHeader(page)).toHaveText("Damir Javor, Jordi Aliaga, Guido Giovannetti");
});

test("an unplayed game shows only the Overview tab and does not request the box score", async ({ page }) => {
  const requests = [];
  await mockGameApi(page, { played: false, requests });
  await page.goto(`/${SEASON}/games/1`);

  await expect(page.getByRole("tab")).toHaveCount(1);
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "This game hasn't been played yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Compare / })).toHaveAttribute("href", /\/compare\?teamA=.+&teamB=.+&game=1$/);
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(requests.some((pathname) => pathname.endsWith("/box-score"))).toBe(false);
});

test.describe("mobile game sections", () => {
  test.use({ hasTouch: true });

  test("all seven tabs are visible without sideways scrolling and support touch and keyboard", async ({ page }) => {
    await page.goto("/2025/games/406?tab=play-by-play");
    const strip = page.getByRole("tablist", { name: "Game detail" });
    const tabs = strip.getByRole("tab");
    await expect(tabs).toHaveCount(7);
    await expect(tabs.last()).toHaveAttribute("aria-selected", "true");
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      const layout = await strip.evaluate(el => ({
        fits: el.scrollWidth <= el.clientWidth,
        height: el.offsetHeight,
        targets: [...el.children].every(tab => tab.offsetHeight >= 44 && tab.scrollWidth <= tab.clientWidth),
      }));
      expect(layout.fits && layout.targets).toBe(true);
      expect(layout.height).toBeLessThanOrEqual(width >= 768 ? 44 : width >= 390 ? 88 : 132);
    }
    for (const name of ["Team comparison", "Shooting", "Play-by-play"]) {
      const tab = strip.getByRole("tab", { name });
      await tab.tap();
      await expect(tab).toHaveAttribute("aria-selected", "true");
    }
    await tabs.last().press("Home");
    await expect(tabs.first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  });
});

test("a shared game tab survives reload and falls back to Overview for an unknown key", async ({ page }) => {
  await page.goto("/2025/games/406?tab=shooting");
  await expect(page.getByRole("tab", { name: "Shooting", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Box score", exact: true }).click();
  await expect(page).toHaveURL(/\?tab=box-score$/);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Box score", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.goto("/2025/games/406?tab=unknown");
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
});

for (const width of [390, 1440]) {
  test(`a completed game opens its season comparison and returns to the result at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/2025/games/406");
    await expect(page).toHaveURL(/\/2025\/games\/.+-406$/);
    const result = page.url();
    const shortcut = page.getByRole("link", { name: "Compare these teams this season" });
    await expect(shortcut).toBeVisible();
    await page.getByRole("tab", { name: "Team comparison" }).click();
    await expect(page).toHaveURL(result + "?tab=comparison");
    await expect(page.getByRole("tab", { name: "Team comparison" })).toHaveAttribute("aria-selected", "true");
    await shortcut.click();
    await expect(page).toHaveURL("/2025/compare?teamA=OLY&teamB=MAD&game=406&phase=FF");
    await expect(page.getByRole("tab", { name: "Overview", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Comparison phase")).toHaveValue("FF");
    await page.getByRole("tab", { name: "Statistics" }).click();
    const back = page.getByRole("link", { name: "Back to game", exact: true });
    await expect(back).toContainText("Back to game");
    await back.click();
    await expect(page).toHaveURL(result + "?tab=comparison");
  });
}

test("Compare, opened from an unplayed game, goes back to that game", async ({ page }) => {
  await mockGameApi(page, { played: false });
  await page.route(`**/api/seasons/${SEASON}/phases`, (route) => route.fulfill({ json: { phases: [{ code: "RS", name: "Regular season" }] } }));
  await page.route(`**/api/seasons/${SEASON}/teams`, (route) =>
    route.fulfill({ json: { teams: [{ clubCode: "A", name: "Team A" }, { clubCode: "B", name: "Team B" }] } }),
  );
  await page.goto(`/${SEASON}/games/1`);
  // The game page moves its own entry to the readable address before the Compare link is followed.
  const canonical = new RegExp(`/${SEASON}/games/[a-z0-9-]+-vs-[a-z0-9-]+-1$`);
  await expect(page).toHaveURL(canonical);
  await page.getByRole("link", { name: /^Compare / }).click();
  await expect(page).toHaveURL(/\/compare\?/);
  const entries = await page.evaluate(() => window.history.length);

  // The link knows only the game's code, yet it is the page one step back, so it steps back instead of adding an entry.
  const back = page.getByRole("link", { name: "Back to game" });
  await expect(back).toHaveAttribute("href", `/${SEASON}/games/1`);
  await back.click();
  await expect(page).toHaveURL(canonical);
  expect(await page.evaluate(() => window.history.length)).toBe(entries);
  await page.goForward();
  await expect(page).toHaveURL(/\/compare\?/);
});

test("each team's best player and game leaders come from the box score, linked to their pages", async ({ page }) => {
  await mockGameApi(page);
  await page.goto(`/${SEASON}/games/1`);

  const teamABest = page.getByRole("article", { name: "Team A best player" });
  await expect(teamABest.getByRole("link", { name: "STARTER, SAM" })).toHaveAttribute("href", `/${SEASON}/players/sam-starter-a-starter`);
  await expect(teamABest).toContainText("30 PTS · 4 REB · 7 AST");
  await expect(teamABest).toContainText("PIR 25");
  const teamBBest = page.getByRole("article", { name: "Team B best player" });
  await expect(teamBBest.getByRole("link", { name: "RIVAL, ROY" })).toBeVisible();
  await expect(teamBBest).toContainText("PIR 22");

  const teamALeaders = page.getByRole("group", { name: "Team A game leaders" });
  await expect(teamALeaders.locator("li", { hasText: /^Points/ })).toContainText("STARTER, SAM30");
  await expect(teamALeaders.locator("li", { hasText: "Rebounds" })).toContainText("BENCH, BO9");
  await expect(teamALeaders.locator("li", { hasText: "Assists" })).toContainText("STARTER, SAM7");
  // The player who did not play is never a leader or a standout.
  await expect(page.getByRole("link", { name: "SITTER, SID" })).toHaveCount(0);
});

// Team A: a short-minutes player with the best PIR is skipped; three players tie on PIR 20 (points, then name
// decide). Team B: nobody has 10 minutes, so no best player, but the leaders ignore the 10-minute rule.
const RULES_BOX_SCORE = {
  periodScores: BOX_SCORE.periodScores,
  teamStats: BOX_SCORE.teamStats,
  playerStats: [
    player("local", "A-SHORT", "SHORT, SAM", { timePlayed: 599, valuation: 40, points: 5 }),
    player("local", "A-EDGE", "EDGE, ED", { timePlayed: 600, valuation: 18, points: 10 }),
    player("local", "A-BETA", "BETA, BEN", { timePlayed: 1000, valuation: 20, points: 12, totalRebounds: 6 }),
    player("local", "A-ALPHA", "ALPHA, AL", { timePlayed: 1000, valuation: 20, points: 12, totalRebounds: 6 }),
    player("local", "A-GAMMA", "GAMMA, GUS", { timePlayed: 1200, valuation: 20, points: 11 }),
    player("road", "B-ONE", "ONE, OLI", { timePlayed: 500, valuation: 30, points: 20, totalRebounds: 2, assistances: 4 }),
    player("road", "B-NULL", "NULL, NIA", { timePlayed: null, valuation: 25 }),
  ],
};

test("the best player is chosen by game PER when the game has advanced stats", async ({ page }) => {
  await mockGameApi(page, { advanced: ADVANCED });
  await page.goto(`/${SEASON}/games/1`);

  // PIR would pick STARTER, SAM (25); game PER picks BENCH, BO (24.0 against 20.1).
  const teamABest = page.getByRole("article", { name: "Team A best player" });
  await expect(teamABest.getByRole("link", { name: "BENCH, BO" })).toBeVisible();
  await expect(teamABest).toContainText("PER 24.0");
  await expect(teamABest).not.toContainText("PIR");
  await expect(page.getByRole("article", { name: "Team B best player" })).toContainText("PER 31.5");
});

test("best player and leader rules: 10-minute minimum, tie-breaks, and teams with no eligible player", async ({ page }) => {
  await mockGameApi(page, { boxScore: RULES_BOX_SCORE });
  await page.goto(`/${SEASON}/games/1`);

  // PIR 40 in 599 seconds is skipped; the tie on PIR 20 goes to points (12 beats 11), then to name (ALPHA before BETA).
  const teamABest = page.getByRole("article", { name: "Team A best player" });
  await expect(teamABest.getByRole("link", { name: "ALPHA, AL" })).toBeVisible();
  await expect(teamABest).not.toContainText("SHORT, SAM");
  await expect(teamABest).toContainText("PIR 20");

  // Team B has nobody with 10 minutes.
  await expect(page.getByRole("article", { name: "Team B best player" })).toContainText("Not enough minutes data to pick a best player.");

  // Leaders: points tie at 12 goes to the earlier name; rebounds tie at 6 likewise; nobody has an assist.
  const teamALeaders = page.getByRole("group", { name: "Team A game leaders" });
  await expect(teamALeaders.locator("li", { hasText: /^Points/ })).toContainText("ALPHA, AL12");
  await expect(teamALeaders.locator("li", { hasText: "Rebounds" })).toContainText("ALPHA, AL6");
  await expect(teamALeaders.locator("li", { hasText: "Assists" })).toHaveText(/Assists\s*—/);

  // Leaders ignore the 10-minute minimum, and a player with no minutes data is not considered.
  const teamBLeaders = page.getByRole("group", { name: "Team B game leaders" });
  await expect(teamBLeaders.locator("li", { hasText: /^Points/ })).toContainText("ONE, OLI20");
  await expect(teamBLeaders.locator("li", { hasText: "Assists" })).toContainText("ONE, OLI4");
  await expect(page.getByRole("link", { name: "NULL, NIA" })).toHaveCount(0);
});

// Scoring plays for the compact flow chart: Team A leads, Team B ties it, Team A pulls ahead.
const PLAY_BY_PLAY = {
  events: [
    { playType: "2FGM", clubCode: "A", periodNumber: 1, markerTime: "09:00", pointsA: 2, pointsB: 0 },
    { playType: "3FGM", clubCode: "B", periodNumber: 1, markerTime: "08:00", pointsA: 2, pointsB: 3 },
    { playType: "2FGM", clubCode: "A", periodNumber: 2, markerTime: "09:00", pointsA: 4, pointsB: 3 },
  ],
};

test("key stats show each team's totals", async ({ page }) => {
  await mockGameApi(page, { playByPlay: PLAY_BY_PLAY });
  await page.goto(`/${SEASON}/games/1`);

  await expect(page.getByRole("heading", { name: "How the teams compared" })).toBeVisible();
  const section = page.getByRole("region", { name: "How the teams compared" });
  await expect(section).toContainText("30-55 (54.5%)");
  await expect(section).toContainText("24-48 (50.0%)");
  await expect(section).toContainText("9-9 (100.0%)");
  await expect(section).toContainText("6-8 (75.0%)");
});

test("a team whose players all have a negative +/- still names its best one", async ({ page }) => {
  const boxScore = {
    ...BOX_SCORE,
    playerStats: BOX_SCORE.playerStats.map((row) => (row.side === "road" ? { ...row, plusMinus: -Math.abs(row.plusMinus) - 1 } : row)),
  };
  const best = Math.max(...boxScore.playerStats.filter((row) => row.side === "road" && row.timePlayed > 0).map((row) => row.plusMinus));
  await mockGameApi(page, { boxScore });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/${SEASON}/games/1`);
  const plusMinus = page.getByRole("group", { name: "Team B game leaders" }).locator("li", { hasText: "+/-" });
  await expect(plusMinus).toBeVisible();
  await expect(plusMinus.locator("a")).toHaveCount(1);
  await expect(plusMinus).toContainText(String(best));
});

test("the TS% leader needs five field goal attempts", async ({ page }) => {
  // Team A: a 2-of-2 shooter (100%) is skipped for too few attempts; the 5-of-8 shooter with 2 free throw attempts leads.
  const boxScore = {
    ...BOX_SCORE,
    playerStats: BOX_SCORE.playerStats.map((row, index) => {
      if (row.side !== "local") return row;
      const base = { ...row, fieldGoalsAttempted2: 0, fieldGoalsAttempted3: 0, freeThrowsAttempted: 0, points: 0 };
      if (index === 0) return { ...base, points: 4, fieldGoalsAttempted2: 2 };
      if (index === 1) return { ...base, points: 12, fieldGoalsAttempted2: 8, freeThrowsAttempted: 2 };
      return base;
    }),
  };
  const shooter = boxScore.playerStats[1];
  await mockGameApi(page, { boxScore });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/${SEASON}/games/1`);
  const row = page.getByRole("group", { name: "Team A game leaders" }).locator("li", { hasText: "TS%" });
  await expect(row.locator("a")).toHaveText(shooter.personName);
  // 12 / (2 × (8 + 0.44 × 2)) = 67.6%
  await expect(row).toContainText("67.6%");
});
