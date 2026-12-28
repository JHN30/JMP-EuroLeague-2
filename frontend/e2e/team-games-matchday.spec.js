import { test, expect } from "@playwright/test";
import { teamPath } from "../src/lib/pagePaths";

// The team page's Games tab with a schedule of known scores: Partizan against made-up results, at a fixed time.
const NOW = Date.parse("2026-12-28T12:00:00Z");
const DAY = 24 * 3600_000;
const club = (code, name) => ({ clubCode: code, tvCode: code, abbreviatedName: name, name, crestUrl: null });
const PAR = club("PAR", "Partizan");
const RIVALS = [club("AAA", "Alpha"), club("BBB", "Bravo"), club("CCC", "Charlie"), club("DDD", "Delta")];

// `score` is the club's score first, null for a game to come. Every second game is away, one a week.
function game(round, score, extra = {}, offset = 0) {
  const away = round % 2 === 1;
  const rival = RIVALS[round % RIVALS.length];
  const [own, other] = score ?? [null, null];
  return {
    gameCode: 9000 + round, phaseCode: "RS", phaseName: "Regular Season", roundNumber: round, roundName: `Round ${round}`,
    scheduledAt: new Date(NOW + offset * DAY).toISOString(), played: Boolean(score), status: score ? "completed" : "scheduled",
    localTeam: away ? rival : PAR, roadTeam: away ? PAR : rival,
    localScore: away ? other : own, roadScore: away ? own : other, ...extra,
  };
}

async function open(page, games, { status = "inProgress", query = "" } = {}) {
  const history = [];
  await page.clock.setFixedTime(new Date(NOW));
  await page.route((url) => /\/teams\/PAR\/games$/.test(url.pathname), (route) => {
    history.push(route.request().url());
    return route.fulfill({ json: { games, pagination: { hasMore: false } } });
  });
  await page.route((url) => /\/seasons\/[^/]+\/format$/.test(url.pathname), async (route) => {
    const body = await (await route.fetch()).json();
    return route.fulfill({ json: { format: { ...body.format, status } } });
  });
  // The full address, as links in the app have it. A short one is replaced just after loading, and a click in that moment is lost for Back.
  const { team } = await (await page.request.get("http://localhost:3000/api/seasons/2026/teams/PAR")).json();
  await page.goto(`${teamPath(2026, team)}?tab=games${query}`);
  await expect(page.getByRole("group", { name: "Venue" })).toBeVisible({ timeout: 30_000 });
  return history;
}

const section = (page, name) => page.locator("section", { has: page.getByRole("heading", { name }) });
const featured = (page) => page.getByRole("region", { name: "Featured game" });
const facts = (page) => section(page, "Scoring margin").locator("dd");
const venue = (page, name) => page.getByRole("group", { name: "Venue" }).getByRole("button", { name, exact: true });

// Rounds 1 to 6 played (W L W L W L), 7 to 9 to come. Round 5 and 9 are both away to Bravo, round 1 too.
const SEASON = [
  game(1, [90, 80], {}, -42), game(2, [70, 75], {}, -35), game(3, [101, 100], {}, -28),
  game(4, [60, 80], {}, -21), game(5, [88, 80], {}, -14), game(6, [77, 79], {}, -7),
  game(7, null, {}, 1), game(8, null, {}, 8), game(9, null, {}, 15),
];

test("the opening shows the next game, inspects a recent one and its other meeting, and resets", async ({ page }) => {
  const history = await open(page, SEASON);
  const panel = featured(page);
  await expect(panel.getByRole("heading", { name: "Next game" })).toBeVisible();
  await expect(panel).toContainText("Delta");
  await expect(panel.getByRole("link", { name: /^Game preview/ })).toHaveAttribute("href", /-9007$/);

  const five = section(page, "Last five").getByRole("listitem").getByRole("button");
  await expect(five).toHaveCount(5);
  await expect(section(page, "Last five")).toContainText("2-3 · -3.6 average margin");
  // Round 6, a home loss to Charlie, who also visited in round 2.
  await five.last().click();
  await expect(five.last()).toBeFocused();
  await expect(five.last()).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toContainText("Loss -2");
  await panel.getByRole("button", { name: /^Previous meeting · R2 70-75$/ }).click();
  // Round 2 is the oldest Charlie game, so its other meeting is the later one.
  await expect(panel.getByRole("button", { name: /^Later meeting · R6 77-79$/ })).toBeFocused();
  await expect(panel.getByRole("link", { name: /^Box score/ })).toHaveAttribute("href", /-9002$/);

  // The arrows stop at both ends without dropping the focus.
  const earlier = panel.getByRole("button", { name: "Earlier game" });
  await earlier.click();
  await expect(earlier).toBeDisabled();
  await expect(earlier).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("link", { name: /^Box score/ })).toHaveAttribute("href", /-9001$/);
  await panel.getByRole("button", { name: "Next game", exact: true }).click();
  await expect(panel.getByRole("heading", { name: "Next game" })).toBeFocused();
  const later = panel.getByRole("button", { name: "Later game" });
  await later.click();
  await later.click();
  await expect(later).toBeDisabled();

  // Away: rounds 1, 3 and 5 won, 7 and 9 to come. The choice of game goes with the old venue.
  await venue(page, "Away").click();
  await expect(panel.getByRole("heading", { name: "Next game" })).toBeVisible();
  await expect(facts(page)).toHaveText(["3-0", "+6.3", "W3"]);
  await expect(section(page, /^Results/).locator("ul > li")).toHaveCount(3);
  await expect(section(page, /^Upcoming/).locator("ul > li")).toHaveCount(2);
  await expect(section(page, "Recent results").getByRole("listitem")).toHaveCount(3);
  expect(history).toHaveLength(1);
});

test("a schedule without results is only a matchup and one list, and a finished one opens on the latest result", async ({ page }) => {
  await open(page, SEASON.slice(6));
  await expect(featured(page).getByRole("heading", { name: "Next game" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Last five|Recent results|Scoring margin|^Results/ })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Schedule" })).toHaveCount(0);

  await page.unrouteAll();
  await open(page, [SEASON[0]], { status: "completed" });
  await expect(featured(page).getByRole("heading", { name: "Final" })).toBeVisible();
  await expect(section(page, "Recent results").getByRole("listitem")).toHaveCount(1);
  await expect(featured(page).getByRole("button", { name: "Earlier game" })).toBeDisabled();
  await expect(featured(page).getByRole("button", { name: "Later game" })).toBeDisabled();
  await venue(page, "Home").click();
  await expect(page.getByText("No home games in the Regular Season.")).toBeVisible();
  await expect(featured(page)).toHaveCount(0);
  await venue(page, "All venues").click();
  await expect(featured(page)).toBeVisible();
});

test("a walkover, a missing score and a tie never become losses or margins they are not", async ({ page }) => {
  await open(page, [
    game(1, [90, 80], {}, -42),
    game(2, [70, 75], {}, -35),
    game(3, null, { played: true, status: "completed" }, -28),
    game(4, [80, 80], {}, -21),
    game(5, [20, 0], { gameStatus: "Walkover" }, -14),
    game(6, null, { status: "cancelled" }, -7),
    game(7, null, { status: "postponed" }, 1),
    game(8, null, {}, 8),
    game(9, null, { scheduledAt: null }),
  ]);
  // The walkover counts as a win. The average is over +10, -5 and 0.
  await expect(facts(page)).toHaveText(["2-1", "+1.7", "W1"]);
  await expect(section(page, "Scoring margin").getByRole("listitem")).toHaveCount(3);
  const results = section(page, /^Results/);
  for (const [name, count] of [["All", 5], ["Wins", 2], ["Losses", 1]]) {
    await results.getByRole("button", { name: `${name} ${count}`, exact: true }).click();
    await expect(results.locator("ul > li")).toHaveCount(count);
  }
  await results.getByRole("button", { name: /^All/ }).click();
  await expect(results.locator("ul > li").nth(0)).toContainText("Forfeit");
  await expect(results.locator("ul > li").nth(2)).toContainText("Score unavailable");

  // A postponed game keeps its label and is not the next one, and an undated game comes last.
  await expect(featured(page).getByRole("heading", { name: "Next game" })).toBeVisible();
  await expect(featured(page)).toContainText("Round 8");
  const upcoming = section(page, /^Upcoming/).locator("ul > li");
  await expect(upcoming.nth(0)).toContainText("Postponed");
  await expect(upcoming.nth(1)).toContainText("Next");
  await expect(upcoming.nth(2)).toContainText("TBD");
  await expect(section(page, /^Cancelled games/).locator("ul > li")).toHaveCount(1);

  await results.getByRole("button", { name: /^Losses/ }).click();
  await venue(page, "Away").click();
  await expect(results.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "true");
  await results.getByRole("button", { name: "Losses 0" }).click();
  await expect(results.getByText("No games match this filter.")).toBeVisible();
});

// Twenty-four results and twelve games to come.
const LONG = [
  ...Array.from({ length: 24 }, (_, i) => game(i + 1, i % 3 ? [80 + i, 70] : [70, 75 + i], {}, (i - 24) * 3)),
  ...Array.from({ length: 12 }, (_, i) => game(i + 25, null, {}, i * 3 + 1)),
];

test.describe("touch schedule", () => {
  test.use({ hasTouch: true });

  test("labels stay inside their buttons at double text size", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await open(page, LONG);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await page.evaluate(() => document.fonts.ready);
    const schedule = page.getByRole("group", { name: "Schedule" });
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const label of ["Upcoming 12", "Results 24"]) {
        const choice = schedule.getByRole("button", { name: label });
        const overflow = await schedule.getByRole("button").evaluateAll(buttons =>
          buttons.map(button => button.scrollWidth - button.clientWidth)
        );
        expect(Math.max(...overflow)).toBeLessThanOrEqual(1);
        await choice.click();
        await expect(choice).toHaveAttribute("aria-pressed", "true");
      }
    }
  });
});

test("the chart pages back to the first round and forward again on one scale", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, LONG);
  const chart = section(page, "Scoring margin");
  const range = chart.getByRole("status");
  const summary = await facts(page).allTextContents();
  const older = chart.getByRole("button", { name: "Older results" });
  const newer = chart.getByRole("button", { name: "Newer results" });
  await expect(range).toHaveText(/ to R24$/);
  await expect(newer).toBeDisabled();
  while (await older.isEnabled()) await older.click();
  await expect(range).toHaveText(/^R1 to /);
  expect(await facts(page).allTextContents()).toEqual(summary);
  // A wider screen shows more rounds and still starts at the first.
  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(range).toHaveText(/^R1 to R(1[89]|2\d)$/);
  while (await newer.isEnabled()) await newer.click();
  await expect(range).toHaveText(/ to R24$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(range).toHaveText(/ to R24$/);
});

test("Back restores the featured link, an earlier bar and an expanded fixture with the choices around them", async ({ page }) => {
  // Choosing a result scrolls smoothly otherwise, and the position is measured right after it.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, LONG, { query: "&phase=RS" });
  const leaveAndReturn = async (link) => {
    await link.focus();
    const code = await link.getAttribute("data-fixture-code");
    const scroll = await page.evaluate(() => window.scrollY);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/games/.*${code}$`));
    await expect(page.getByRole("group", { name: "Venue" })).toHaveCount(0);
    await page.goBack();
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport();
    await expect(link).toHaveAttribute("data-fixture-code", code);
    await expect.poll(async () => Math.abs(await page.evaluate(() => window.scrollY) - scroll)).toBeLessThan(5);
  };

  const panel = featured(page);
  await section(page, "Last five").getByRole("button").nth(1).click();
  await leaveAndReturn(panel.getByRole("link"));
  await expect(section(page, "Last five").getByRole("button").nth(1)).toHaveAttribute("aria-pressed", "true");

  const chart = section(page, "Scoring margin");
  await chart.getByRole("button", { name: "Older results" }).click();
  const range = await chart.getByRole("status").textContent();
  await leaveAndReturn(chart.getByRole("link").nth(2));
  await expect(chart.getByRole("status")).toHaveText(range);

  await venue(page, "Home").click();
  await venue(page, "All venues").click();
  // Coming back into a venue must not repeat the return to the bar.
  await expect(venue(page, "All venues")).toBeFocused();
  const upcoming = section(page, /^Upcoming/);
  await upcoming.getByRole("button", { name: "Show all 12 fixtures" }).click();
  await leaveAndReturn(upcoming.getByRole("link").nth(10));
  await expect(upcoming.getByRole("button", { name: "Show fewer" })).toBeVisible();
});

test("a fixture opened on a desktop is still in view when the screen is narrow on return", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await open(page, LONG);
  const result = section(page, /^Results/).getByRole("link").nth(6);
  await result.click();
  await expect(page.getByRole("group", { name: "Venue" })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goBack();
  await expect(result).toBeFocused();
  await expect(result).toBeInViewport();
});
