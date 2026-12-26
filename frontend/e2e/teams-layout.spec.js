import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug, mockLayoutImages } from "./support/layout";

test.beforeEach(async ({ page }) => { await mockLayoutImages(page); });

// The Teams directory: the club data on each card.
const API = "http://localhost:3000/api/seasons";
async function liveSeason(page) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  const { teams } = await (await page.request.get(`${API}/${code}/teams`)).json();
  return { slug, teams };
}

const cards = (page) => page.locator("main ul > li > a");

function mockTeams(page, teams) {
  return page.route("**/api/seasons/*/teams", (route) => route.fulfill({ json: { teams } }));
}

const team = (clubCode, overrides = {}) => ({ clubCode, name: `Club ${clubCode}`, abbreviatedName: `Club ${clubCode}`, tvCode: clubCode, countryCode: "GRE", crestUrl: null, ...overrides });

test("the teams list carries each club's city, as text or null", async ({ page }) => {
  const { teams } = await liveSeason(page);
  expect(teams.length).toBeGreaterThan(0);
  for (const club of teams) {
    expect(club, club.clubCode).toHaveProperty("city");
    if (club.city !== null) expect(club.city.trim().length, club.clubCode).toBeGreaterThan(0);
  }
});

const STANDINGS = "**/api/seasons/*/phases/RS/standings";
const standing = (clubCode, position, gamesWon, gamesLost, groupName = null) => ({ clubCode, groupName, basic: { position, gamesWon, gamesLost }, form: [] });
const placeLine = (card) => card.locator(".club-caption p");
const stats = (card) => card.locator("dd");

test("club cards use visible A–Z names, link to profiles and show the most recent five in order", async ({ page }) => {
  const { slug } = await liveSeason(page);
  await mockTeams(page, [
    team("MIL", { name: "Armani Olimpia Milan", abbreviatedName: "Milan" }),
    team("BAS", { name: "Kosner Baskonia", abbreviatedName: "Baskonia" }),
  ]);
  const form = [6, 3, 5, 1, 2, 4].map((resultOrdinal) => ({ resultOrdinal, result: resultOrdinal % 2 ? "L" : "W" }));
  await page.route(STANDINGS, (route) => route.fulfill({ json: { standings: [{ ...standing("BAS", 2, 3, 3), form }, standing("MIL", 1, 4, 2)] } }));
  await page.goto(`/${slug}/teams`);
  await expect(cards(page).locator("h2")).toHaveText(["Baskonia", "Milan"]);
  await expect(page.locator("main input, main select")).toHaveCount(0);
  await expect(cards(page).first().locator(".team-form > span")).toHaveText(["W", "L", "W", "L", "W"]);
  await expect(cards(page).first()).toHaveAttribute("href", `/${slug}/teams/kosner-baskonia-bas`);
  await expect(cards(page).first().locator(".club-banner b")).toHaveText("BAS");
});

test("each card shows the club's city with its country and its regular-season place and record", async ({ page }) => {
  const { slug } = await liveSeason(page);
  await mockTeams(page, [
    team("AAA", { city: "Athens" }),
    team("BBB", { city: "Roma", countryCode: "ITA" }),
    team("CCC", { city: null }),
    team("DDD", { city: "Saint Petersburg", countryCode: "RUS" }),
    team("EEE", { city: "Madrid", countryCode: null }),
  ]);
  await page.route(STANDINGS, (route) => route.fulfill({ json: { standings: [standing("AAA", 3, 22, 12), standing("BBB", 11, 2, 1), standing("CCC", 1, 0, 0)] } }));
  await page.goto(`/${slug}/teams`);
  await expect(cards(page)).toHaveCount(5);
  await expect(stats(cards(page).nth(0))).toHaveText(["3rd", "22–12", "—"]);

  // The stored city is shown as is, a local spelling reads in English, and a missing city or country leaves the other alone.
  await expect(placeLine(cards(page).nth(0))).toHaveText("Athens · GRE");
  await expect(placeLine(cards(page).nth(1))).toHaveText("Rome · ITA");
  await expect(placeLine(cards(page).nth(2))).toHaveText("GRE");
  await expect(placeLine(cards(page).nth(3))).toHaveText("Saint Petersburg · RUS");
  await expect(placeLine(cards(page).nth(4))).toHaveText("Madrid");
  // Unplayed and unavailable records have different explanations.
  await expect(stats(cards(page).nth(1))).toHaveText(["11th", "2–1", "—"]);
  await expect(cards(page).nth(2)).toContainText("No games yet");
  await expect(cards(page).nth(3)).toContainText("Record unavailable");
});

test("in a regular season split into groups, the place is the club's place in its group", async ({ page }) => {
  const { slug } = await liveSeason(page);
  await mockTeams(page, [team("AAA"), team("BBB")]);
  await page.route(STANDINGS, (route) => route.fulfill({ json: { standings: [standing("AAA", 2, 5, 1, "A"), standing("BBB", 1, 6, 0, "B")] } }));
  await page.goto(`/${slug}/teams`);
  await expect(cards(page).nth(0).locator("dt").first()).toHaveText("Group A");
  await expect(stats(cards(page).nth(0))).toHaveText(["2nd", "5–1", "—"]);
  await expect(cards(page).nth(1).locator("dt").first()).toHaveText("Group B");
  await expect(stats(cards(page).nth(1))).toHaveText(["1st", "6–0", "—"]);
});

test("a standings error retains all clubs and supports retry", async ({ page }) => {
  const { slug } = await liveSeason(page);
  await mockTeams(page, [team("AAA", { city: "Kaunas", countryCode: "LTU" }), team("BBB")]);
  await page.route(STANDINGS, (route) => route.fulfill({ status: 500, json: { error: "Mocked failure" } }));
  await page.goto(`/${slug}/teams`);
  await expect(cards(page)).toHaveCount(2);
  await expect(placeLine(cards(page).nth(0))).toHaveText("Kaunas · LTU");
  await expect(page.getByText(/Standings unavailable/)).toBeVisible({ timeout: 15000 });
  await expect(cards(page).locator("dl")).toHaveCount(0);
  await page.route(STANDINGS, (route) => route.fulfill({ json: { standings: [standing("AAA", 2, 3, 1)] } }));
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(stats(cards(page).first())).toHaveText(["2nd", "3–1", "—"]);
  await expect(page.getByText(/Standings unavailable/)).toHaveCount(0);
});

test("keyboard navigation keeps club results above the first-visit banner and restores the card on Back", async ({ page }) => {
  const { slug } = await liveSeason(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.removeItem("analytics-consent"));
  await page.goto(`/${slug}/teams`);
  await expect(cards(page).first().locator("dl")).toBeVisible();
  const banner = page.getByRole("region", { name: "Cookie consent" });
  await expect(banner).toBeVisible();
  await cards(page).first().focus();
  for (let i = 1; i <= 4; i++) {
    await page.keyboard.press("Tab");
    const card = cards(page).nth(i);
    await expect(card).toBeFocused();
    const box = await card.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual((await banner.boundingBox()).y);
  }
  const href = await cards(page).nth(4).getAttribute("href");
  await page.keyboard.press("Enter");
  await page.waitForURL(href);
  await page.goBack();
  await expect(cards(page).nth(4)).toBeFocused();
});

test("excluded clubs stay in the directory and link to their season profiles", async ({ page }) => {
  await page.goto("/2021/teams");
  const excluded = cards(page).filter({ hasText: "Excluded from standings" });
  await expect(excluded).toHaveCount(3);
  await expect(excluded.first()).toHaveAttribute("href", /^\/2021\/teams\//);
  await expect(page.locator("main a[href='/2021/standings']")).toBeVisible();
});
