import { test, expect } from "@playwright/test";
import { veteranPlayer } from "./support/player";

// The player page's Season by season tab tab. The data is live (a player of the current season who also played earlier); the states are mocked.
async function openCareer(page, href) {
  await page.goto(href);
  await page.getByRole("tab", { name: "Season by season" }).click();
  await expect(page.getByRole("region", { name: "Season by season table" })).toBeVisible({ timeout: 60_000 });
}

const LLULL = "/2025-26/players/TGB";
const BONGA = "/2025-26/players/006760";

const seasonLinks = (page) => page.getByRole("region", { name: "Season by season table" }).locator("tbody td:first-child a");
// A season's GP cell: the fourth, after the season, the team and the age. The total is its first line; the games after
// the regular season are listed under it.
const gamesCell = (page, season) =>
  page.getByRole("region", { name: "Season by season table" }).locator("tbody tr").filter({ has: page.getByRole("link", { name: season, exact: true }) }).locator("td").nth(3);
const gamesOf = async (page, season) => Number((await gamesCell(page, season).innerText()).split("\n")[0]);

test("the tab opens on all games, and the regular season drops the seasons without regular-season games", async ({ page }) => {
  test.setTimeout(120_000);
  await openCareer(page, LLULL);
  const phases = page.getByRole("tablist", { name: "Games counted" });
  await expect(phases.getByRole("tab", { name: "All games" })).toHaveAttribute("aria-selected", "true");
  const summary = page.locator('section[aria-label="Career summary"]');
  await expect(summary).toContainText("every phase");

  // Every phase: 30 games in 2014-15 and the 4 playoff games of 2017-18.
  expect(await gamesOf(page, "2014-15")).toBe(30);
  // Under the total, the games after the regular season: 10 + 14 Top 16 + 6 postseason.
  await expect(gamesCell(page, "2014-15")).toContainText("14 Top 16");
  await expect(gamesCell(page, "2014-15")).toContainText("6 postseason");
  expect(await gamesOf(page, "2017-18")).toBe(4);
  await expect(gamesCell(page, "2017-18")).toContainText("4 postseason");
  const games = () => summary.locator("p").nth(1).innerText().then((text) => Number(text.replace(/\D/g, "")));
  expect(await games()).toBeGreaterThan(326);

  // The regular season: 10 games in 2014-15, and 2017-18 leaves the table and the season count.
  await phases.getByRole("tab", { name: "Regular season" }).click();
  await expect(summary).toContainText("regular season");
  expect(await gamesOf(page, "2014-15")).toBe(10);
  await expect(gamesCell(page, "2014-15")).not.toContainText("postseason");
  await expect(seasonLinks(page).filter({ hasText: "2017-18" })).toHaveCount(0);
  // The total is the sum of the seasons in the table (2026-27 keeps adding games).
  const seasonGames = await page.getByRole("region", { name: "Season by season table" }).locator("tbody tr")
    .evaluateAll((rows) => rows.reduce((sum, row) => sum + Number(row.children[3].innerText.split("\n")[0]), 0));
  expect(await games()).toBe(seasonGames);
  expect(seasonGames).toBeGreaterThanOrEqual(326);
  await expect(summary.locator("p").first()).toHaveText(String(await seasonLinks(page).count()));
});

test("the table shows per game, totals and role, each with its career row", async ({ page }) => {
  test.setTimeout(120_000);
  await openCareer(page, BONGA);
  const table = page.getByRole("region", { name: "Season by season table" });
  const headers = () => table.locator("thead th").allInnerTexts();

  expect(await headers()).toEqual(expect.arrayContaining(["GP", "PTS", "TS%"]));
  await expect(table.locator("tfoot")).toContainText("Career");

  await page.getByRole("tab", { name: "Totals", exact: true }).click();
  expect(await headers()).toEqual(expect.arrayContaining(["GP", "PTS", "2PM-A", "3PM-A", "FTM-A"]));
  // The career row is the sum of the seasons (PTS is the sixth column).
  const points = await table.locator("tbody tr").evaluateAll((rows) => rows.map((row) => Number(row.children[5].textContent.replace(/\D/g, ""))));
  const careerPoints = Number((await table.locator("tfoot td").nth(5).innerText()).replace(/\D/g, ""));
  expect(careerPoints).toBe(points.reduce((sum, value) => sum + value, 0));

  await page.getByRole("tab", { name: "Role", exact: true }).click();
  expect(await headers()).toEqual(expect.arrayContaining(["Started", "USG%", "Pts from 2s"]));
  await expect(table.locator("tbody tr").first().locator("td").nth(3)).toHaveText(/^\d+\/\d+$/);
  // The separate role table is gone.
  await expect(page.getByText("How the role changed")).toHaveCount(0);
});

test("the clubs are stints, and the radar starts on the last three seasons and keeps at least one", async ({ page }) => {
  test.setTimeout(120_000);
  await openCareer(page, LLULL);
  const stints = page.locator('section[aria-label="Teams"] li');
  await expect(stints).toHaveCount(1);
  await expect(stints.first()).toContainText("2007-08 to 2026-27");
  await expect(stints.first()).toContainText("Real Madrid");
  await expect(stints.first()).toContainText("20 seasons");

  const profile = page.locator('section[aria-label="Highs and profile"]');
  await profile.getByRole("button", { name: "Compare the profile by season" }).click();
  const chips = profile.getByRole("group", { name: "Seasons on the radar" }).getByRole("button");
  await expect(chips).toHaveCount(await seasonLinks(page).count());
  const pressed = profile.locator("[aria-pressed=true]");
  const lastThree = (await seasonLinks(page).allInnerTexts()).map((season) => season.trim()).sort().slice(-3);
  await expect(pressed).toHaveText(lastThree);
  await expect(profile.locator("canvas")).toBeVisible({ timeout: 60_000 });

  // Turning seasons off stops at the last one; turning one on adds it.
  for (const season of lastThree.slice(0, 2)) await chips.filter({ hasText: season }).click();
  const lastOn = chips.filter({ hasText: lastThree[2] });
  await expect(lastOn).toBeDisabled();
  await lastOn.click({ force: true });
  await expect(pressed).toHaveText([lastThree[2]]);
  await chips.filter({ hasText: "2014-15" }).click();
  await expect(pressed).toHaveText(["2014-15", lastThree[2]]);
  await expect(profile.locator("canvas")).toBeVisible({ timeout: 60_000 });

  await openCareer(page, BONGA);
  await expect(stints).toHaveCount(3);
  await expect(stints.nth(0)).toContainText("Bayern");
  await expect(stints.nth(0)).toContainText("2022-23 to 2023-24");
  await expect(stints.nth(1)).toContainText("Partizan");
  await expect(stints.nth(2)).toContainText("Panathinaikos");
});

const CAREER = /\/api\/seasons\/[^/]+\/players\/[^/?]+\/career$/;

// Answers the Career tab's one request: "current" keeps only the season the page is on (`slug`), a number answers with that status.
async function shapeCareer(page, answer, slug) {
  await page.route(CAREER, async (route) => {
    if (answer !== "current") return route.fulfill({ status: answer, json: { error: "Mocked" } });
    const response = await route.fetch();
    const { seasons } = await response.json();
    return route.fulfill({ response, json: { seasons: seasons.filter((card) => card.seasonCode.endsWith(slug)) } });
  });
}

test("a player with one season has no Career row, and a player with no seasons says so", async ({ page }) => {
  test.setTimeout(120_000);
  const { href, slug } = await veteranPlayer(page);

  // One season: only the current one answers, so the table has no Career row and the radar one outline.
  await shapeCareer(page, "current", slug);
  await openCareer(page, href);
  await expect(page.getByRole("region", { name: "Season by season table" }).locator("tfoot")).toHaveCount(0);
  await page.unroute(CAREER);

  // No seasons at all after the page itself has loaded.
  await page.goto(href);
  await expect(page.getByRole("tab", { name: "Overview" })).toBeVisible({ timeout: 30_000 });
  await shapeCareer(page, 404);
  await page.getByRole("tab", { name: "Season by season" }).click();
  await expect(page.getByText("No archived seasons found for this player.")).toBeVisible({ timeout: 60_000 });
  await page.unroute(CAREER);
});

test("a failing advanced request leaves the tab standing, with an error and a Retry that fills PER, WS and USG% in", async ({ page }) => {
  test.setTimeout(120_000);
  const { href } = await veteranPlayer(page);
  const ADVANCED = /\/api\/seasons\/[^/]+\/players\/[^/?]+\/career\/advanced$/;
  let failing = true;
  await page.route(ADVANCED, (route) => (failing ? route.fulfill({ status: 500, json: { error: "Mocked" } }) : route.fallback()));
  await openCareer(page, href);

  // Everything else renders, with the advanced columns empty.
  const table = page.getByRole("region", { name: "Season by season table" });
  await expect(page.locator('section[aria-label="Trends"] .panel').first()).toBeVisible();
  await expect(page.locator('section[aria-label="Career summary"]')).toBeVisible();
  const alert = page.getByRole("alert").filter({ hasText: "Could not load PER, win shares and USG%." });
  // The query retries before it gives up, as every query does.
  await expect(alert).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Role", exact: true }).click();
  // USG% is the sixth column of the Role view.
  const usage = () => table.locator("tbody tr").evaluateAll((rows) => rows.map((row) => row.children[5].textContent.trim()));
  expect((await usage()).every((value) => !/\d/.test(value))).toBe(true);

  failing = false;
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(alert).toHaveCount(0);
  await expect.poll(async () => (await usage()).some((value) => /\d%$/.test(value))).toBe(true);
});
