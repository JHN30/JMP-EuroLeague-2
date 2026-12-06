import { test, expect } from "@playwright/test";
import { HEIGHT } from "./support/layout";

// The Head-to-head page: data checks on mocked responses (two very long club names, forty meetings over five seasons).
const SEASONS = [2021, 2022, 2023, 2024, 2025].map((year) => ({ seasonCode: `E${year}`, name: `EuroLeague ${year}-${String(year + 1).slice(2)}`, startYear: year }));
const CLUB_A = { clubCode: "A", name: "Crvena Zvezda Meridianbet Belgrade Basketball Club", abbreviatedName: "Crvena Zvezda", tvCode: "CZV" };
const CLUB_B = { clubCode: "B", name: "Kosner Baskonia Vitoria-Gasteiz Basketball Club", abbreviatedName: "Baskonia", tvCode: "KBA" };
const CLUBS = [CLUB_A, CLUB_B, { clubCode: "C", name: "Anadolu Efes Istanbul", abbreviatedName: "Anadolu Efes", tvCode: "EFS" }];

// Eight meetings a season, home and away alternating; the last of the last season has not been played yet.
function meetingsOf(seasonCode) {
  const season = Number(seasonCode.slice(1)) - 2020;
  return Array.from({ length: 8 }, (_, index) => {
    const aHome = index % 2 === 0;
    const scoreA = 70 + ((index * 7 + season) % 25);
    const scoreB = 68 + ((index * 5 + season * 3) % 25);
    const unplayed = seasonCode === "E2025" && index === 7;
    return {
      gameCode: season * 100 + index,
      played: !unplayed,
      localTeam: aHome ? CLUB_A : CLUB_B,
      roadTeam: aHome ? CLUB_B : CLUB_A,
      localScore: unplayed ? null : aHome ? scoreA : scoreB,
      roadScore: unplayed ? null : aHome ? scoreB : scoreA,
      roundNumber: index * 4 + 1,
      phaseCode: season === 3 && index === 7 ? "FF" : "RS",
      scheduledAt: new Date(Date.UTC(2020 + season, 10 + (index % 2), 1 + index * 3, 18)).toISOString(),
    };
  });
}

// Every meeting as the head-to-head games endpoint answers it: each game with its season, oldest first. `met` lists the seasons with
// meetings; a season Club A was not in has none.
function meetingsAnswer(met = SEASONS.map(({ seasonCode }) => seasonCode)) {
  const games = met
    .flatMap((seasonCode) => meetingsOf(seasonCode).map((game) => ({ ...game, seasonCode })))
    .sort((x, y) => new Date(x.scheduledAt) - new Date(y.scheduledAt));
  return { games };
}

// `games` is "ok", "error" (a 500), "empty" (no meetings), "sparse" (meetings in two of the five seasons only) or a promise that holds the
// games back until it settles. `absent` lists the seasons Club A was not in.
async function mockApi(page, { seasons = "ok", games = "ok", absent = [] } = {}) {
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/seasons") {
      return seasons === "error" ? route.fulfill({ status: 500, json: {} }) : route.fulfill({ json: { seasons: SEASONS } });
    }
    if (/\/teams$/.test(pathname)) return route.fulfill({ json: { teams: CLUBS } });
    if (/\/head-to-head\/games$/.test(pathname)) {
      if (games === "error") return route.fulfill({ status: 500, json: {} });
      if (games instanceof Promise) await games;
      const met = SEASONS.map(({ seasonCode }) => seasonCode)
        .filter((seasonCode) => !absent.includes(seasonCode.slice(1)))
        .filter((seasonCode) => (games === "sparse" ? ["E2022", "E2024"].includes(seasonCode) : games !== "empty"));
      return route.fulfill({ json: meetingsAnswer(met) });
    }
    return route.fulfill({ status: 404, json: {} });
  });
}

const OPEN = "/2025/compare/head-to-head?teamA=A&teamB=B";
const heroOf = (page) => page.locator("section.panel", { hasText: "completed meetings" });
const panelTitled = (page, name) => page.locator("section.panel").filter({ has: page.getByRole("heading", { name, exact: true }) });
const historyOf = (page) => panelTitled(page, "Meetings");

// Every mocked meeting from Club A's side, in date order, as the page reads them.
const MEETINGS = SEASONS.flatMap(({ seasonCode }) => meetingsOf(seasonCode)).sort((x, y) => new Date(x.scheduledAt) - new Date(y.scheduledAt));
const fromA = (game) => {
  const homeIsA = game.localTeam.clubCode === "A";
  const scoreA = homeIsA ? game.localScore : game.roadScore;
  const scoreB = homeIsA ? game.roadScore : game.localScore;
  return { scoreA, scoreB, winner: !game.played ? null : scoreA > scoreB ? "A" : scoreB > scoreA ? "B" : null };
};
const PLAYED = MEETINGS.filter((game) => game.played);
const recordOf = (games) => ({ a: games.filter((game) => fromA(game).winner === "A").length, b: games.filter((game) => fromA(game).winner === "B").length });

test("the Season breakdown lists only the seasons in which the clubs met, with the series and no season range", async ({ page }) => {
  test.setTimeout(60_000);
  await mockApi(page, { games: "sparse" });
  await page.setViewportSize({ width: 320, height: HEIGHT });
  // A link from before the season range was dropped still opens the page, with every season counted.
  await page.goto(`${OPEN}&from=E2023&through=E2024`);
  await expect(page.getByText("16 completed meetings")).toBeVisible({ timeout: 30_000 });
  const rows = page.locator("section.panel", { hasText: "Season breakdown" }).locator("li");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("2022-23");
  await expect(rows.nth(1)).toContainText("2024-25");
  await expect(page.getByText("From season")).toHaveCount(0);
});

test("a club that was not in some of the seasons still has its meetings from the others", async ({ page }) => {
  test.setTimeout(60_000);
  // Club A missing from the first two of five seasons: the API has no games, and so no meetings, for them; not a failure.
  await mockApi(page, { absent: ["2021", "2022"] });
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto(OPEN);
  await expect(page.getByText("23 completed meetings")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Could not load head-to-head history.")).toHaveCount(0);
  const rows = page.locator("section.panel", { hasText: "Season breakdown" }).locator("li");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("2023-24");
  await expect(rows.nth(2)).toContainText("2025-26");
});

test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a tap on the swap button swaps the two clubs", async ({ page }) => {
    test.setTimeout(60_000);
    await mockApi(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(OPEN);
    await expect(page.getByText(/completed meetings/)).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Swap teams" }).tap();
    await expect(page).toHaveURL(/teamA=B&teamB=A/);
    await expect(page.getByRole("img", { name: "Meeting margin timeline from Baskonia's perspective" })).toBeVisible();
  });
});

test("the header shows the series once, with the last ten meetings in order, each linking to its game", async ({ page }) => {
  test.setTimeout(60_000);
  await mockApi(page);
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto(OPEN);
  await expect(page.getByText("39 completed meetings")).toBeVisible({ timeout: 30_000 });
  const { a, b } = recordOf(PLAYED);
  await expect(heroOf(page).locator("span.text-primary")).toHaveText(`${a}-${b}`);
  // No second strip of cards repeats it.
  await expect(page.locator(".kpi-strip")).toHaveCount(0);
  await expect(page.getByText("Series record")).toHaveCount(0);

  const last = PLAYED.slice(-10);
  const codeOf = (game) => ({ A: CLUB_A.tvCode, B: CLUB_B.tvCode })[fromA(game).winner] ?? "-";
  const chips = heroOf(page).locator("ol a");
  await expect(chips).toHaveText(last.map(codeOf));
  const season = (game) => String(2020 + Math.floor(game.gameCode / 100));
  await expect(chips.last()).toHaveAttribute("href", new RegExp(`^/${season(last.at(-1))}/games/[a-z0-9-]+-${last.at(-1).gameCode}$`));
});

test("the records by type of game, the notable meetings and the folded history agree with the meetings", async ({ page }) => {
  test.setTimeout(60_000);
  await mockApi(page);
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto(OPEN);
  await expect(page.getByText("39 completed meetings")).toBeVisible({ timeout: 30_000 });

  // A stage row only for stages the clubs met in: the regular season and one Final Four, no play-in. The Final Four is the neutral court.
  const records = panelTitled(page, "Records by type of game");
  // Each row is read out as one sentence: the type, each club's wins, then the games.
  const rowOf = (label) => records.locator("li .sr-only").filter({ hasText: new RegExp(`^${label.replace(/[()]/g, "\\$&")}:`) });
  const said = ({ a, b }, games) => `${CLUB_A.abbreviatedName} ${a}, ${CLUB_B.abbreviatedName} ${b}, ${games} games`;
  const regularGames = PLAYED.filter((game) => game.phaseCode === "RS");
  await expect(rowOf("Regular season")).toContainText(said(recordOf(regularGames), regularGames.length));
  const finalFour = recordOf(PLAYED.filter((game) => game.phaseCode === "FF"));
  await expect(rowOf("Final Four")).toContainText(said(finalFour, 1));
  await expect(rowOf("Neutral (Final Four)")).toContainText(said(finalFour, 1));
  await expect(rowOf("Play-in")).toHaveCount(0);
  const close = PLAYED.filter((game) => Math.abs(game.localScore - game.roadScore) <= 5);
  await expect(rowOf("Close games (≤5)")).toContainText(`, ${close.length} games`);

  // Each club's biggest win, by its margin.
  const margins = PLAYED.map((game) => fromA(game).scoreA - fromA(game).scoreB);
  const notable = panelTitled(page, "Notable meetings");
  await expect(notable.locator("li", { hasText: `${CLUB_A.abbreviatedName} win` })).toContainText(`+${Math.max(...margins)}`);
  await expect(notable.locator("li", { hasText: `${CLUB_B.abbreviatedName} win` })).toContainText(`+${-Math.min(...margins)}`);

  // The history: the game still to play first, then the played ones newest first; the rest fold behind a button.
  const rows = historyOf(page).locator("li > a");
  await expect(rows).toHaveCount(11);
  await expect(rows.first()).toContainText("Upcoming");
  await expect(rows.nth(1)).toHaveAttribute("href", new RegExp(`/games/[a-z0-9-]+-${PLAYED.at(-1).gameCode}$`));
  const more = historyOf(page).getByRole("button", { name: "Show all 40 meetings" });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(rows).toHaveCount(40);
  await historyOf(page).getByRole("button", { name: "Show fewer" }).click();
  await expect(rows).toHaveCount(11);
});
