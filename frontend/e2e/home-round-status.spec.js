import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";
import { HOME, serveHome, setSchedule } from "./support/home";

// The Home header names the round of the next unplayed game and says where it stands. The clock is fixed and the schedule in Home's
// answer (the next scheduled games, and the games of that round) is made up here, so every state can be reached whatever the season's
// real calendar.
const API = "http://localhost:3000/api/seasons";

// Four real games supply the fields Upcoming games needs; each state sets their start times, results and round.
async function realGames(page, slug) {
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  const { games } = await (await page.request.get(`${API}/${code}/games?status=scheduled&order=asc&limit=4`)).json();
  return games;
}

// `at` are ISO instants and `played` the results, one per game; `round` is the number the games are given.
function roundOf(games, { at, played = [], round = 5 }) {
  return games.map((game, index) => ({ ...game, roundNumber: round, roundName: `Round ${round}`, scheduledAt: at[index], played: Boolean(played[index]) }));
}

// With nothing scheduled, the season's format says why: finished, or waiting for its next stage's fixtures.
const serveRound = (page, { scheduled, round, status }) => serveHome(page, (home) => {
  setSchedule(home, scheduled, round);
  if (status) home.format.status = status;
});

const header = (page) => page.locator("main h1");
const statusLine = (page) => header(page).locator("xpath=following-sibling::p");

async function openHome(page, now) {
  await page.route("**/api/live/games**", route => route.fulfill({ status: 503 }));
  await page.setViewportSize({ width: 390, height: HEIGHT });
  const slug = await seasonSlug(page);
  const games = await realGames(page, slug);
  await page.clock.setFixedTime(new Date(now));
  return { slug, games };
}

// The same four games, one hour apart from 17:45 on Tuesday 13 October 2026 (UTC).
const TUESDAY = ["2026-10-13T17:45:00Z", "2026-10-13T18:45:00Z", "2026-10-13T19:45:00Z", "2026-10-13T20:45:00Z"];
const unplayed = (games) => games.filter((game) => !game.played);

test.describe("the round line", () => {
  test.use({ timezoneId: "UTC", locale: "en-US" });

  for (const [name, now, expected] of [
    ["today", "2026-10-13T08:00:00Z", /^Starts today at 0?5:45\s?PM · Follow live →$/],
  ]) {
    test(`says when the round starts: ${name}`, async ({ page }) => {
      const { slug, games } = await openHome(page, now);
      const round = roundOf(games, { at: TUESDAY });
      await serveRound(page, { scheduled: round, round });
      await page.goto(`/${slug}/home`);
      await expect(header(page)).toHaveText("Round 5", { timeout: 30_000 });
      await expect(statusLine(page)).toHaveText(expected);
    });
  }

  test("says how many games are played and when the next one is, once the round has started", async ({ page }) => {
    const { slug, games } = await openHome(page, "2026-10-13T18:50:00Z");
    // The first two have started (one has its result), two are still to come.
    const round = roundOf(games, { at: TUESDAY, played: [true, false, false, false] });
    await serveRound(page, { scheduled: unplayed(round), round });
    await page.goto(`/${slug}/home`);
    await expect(header(page)).toHaveText("Round 5", { timeout: 30_000 });
    await expect(statusLine(page)).toHaveText(/^Under way · 1 of 4 games played \(confirmed only\) · next game today at 0?7:45\s?PM · Follow live →$/);
  });

  test("says the season has finished when the format says it is complete", async ({ page }) => {
    const { slug } = await openHome(page, "2026-10-14T09:00:00Z");
    await serveRound(page, { scheduled: [], round: [], status: "completed" });
    await page.goto(`/${slug}/home`);
    await expect(header(page)).toHaveText("Season overview", { timeout: 30_000 });
    await expect(statusLine(page)).toHaveText("The season has finished.");
    await expect(page.getByRole("heading", { name: "Upcoming games" })).toHaveCount(0);
  });

  test("an unavailable schedule still offers retry on a completed season", async ({ page }) => {
    const schedule = /\/api\/seasons\/[^/]+\/games\?(?=.*status=scheduled)/;
    await page.route(HOME, route => route.fulfill({ status: 500, json: {} }));
    await page.route(schedule, route => route.fulfill({ status: 500, json: {} }));
    await page.goto("/2025/home");
    const panel = page.locator("section", { has: page.getByRole("heading", { name: "Upcoming games" }) });
    await expect(panel).toContainText("Could not load this section.", { timeout: 20_000 });
    await page.unroute(schedule);
    await panel.getByRole("button", { name: "Retry" }).click();
    await expect(statusLine(page)).toHaveText("The season has finished.");
    await expect(panel).toHaveCount(0);
  });
});
