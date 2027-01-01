import { test, expect } from "@playwright/test";
import { SEASON, mockGameApi } from "./support/game-fixtures";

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

test("a played game keeps its arena, attendance and officials across tabs", async ({ page }) => {
  await page.goto("/2025/games/1");
  await expect(page.getByRole("heading", { name: "Score by period" })).toBeVisible({ timeout: 30_000 });
  const officials = "Damir Javor, Jordi Aliaga, Guido Giovannetti";
  await expect(headerEntry(page, "Officials")).toHaveText(officials);
  await expect(headerEntry(page, "Arena")).toHaveText("Moraca");
  await expect(headerEntry(page, "Attendance")).toHaveText("2,110");
  await expect(page.locator("main dl > div > dt")).toHaveText(["Arena", "Attendance", "Officials"]);
  await page.getByRole("tab", { name: "Box score", exact: true }).click();
  await expect(headerEntry(page, "Attendance")).toHaveText("2,110");
  await expect(headerEntry(page, "Officials")).toHaveText(officials);
});

test("an unplayed game shows only the Overview tab and does not request the box score", async ({ page }) => {
  const requests = [];
  await mockGameApi(page, { played: false, requests, officials: OFFICIALS });
  await page.goto(`/${SEASON}/games/1`);

  await expect(headerEntry(page, "Officials")).toHaveText("Damir Javor, Jordi Aliaga, Guido Giovannetti");
  await expect(page.getByRole("tab")).toHaveCount(1);
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "This game hasn't been played yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Compare / })).toHaveAttribute("href", /\/compare\?teamA=.+&teamB=.+&game=1$/);
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(requests.some((pathname) => pathname.endsWith("/box-score"))).toBe(false);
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

for (const width of [1440]) {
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
