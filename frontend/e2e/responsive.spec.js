import { test, expect } from "@playwright/test";
import { HEIGHT, findPageOverflow, seasonSlug } from "./support/layout";

const staticPage = (name, path) => ({ name, route: async (_page, season) => `/${season}/${path}` });

// A detail page has no fixed address, so it is reached through the first link on its list page.
const detailPage = (name, listPath, linkSelector) => ({
  name,
  route: async (page, season) => {
    await page.goto(`/${season}/${listPath}`);
    return page.locator(linkSelector).first().getAttribute("href");
  },
});

// Every page here is checked for sideways page scroll at 320px, the narrowest width.
const PAGES = [
  { name: "Page not found", route: async () => "/not-a/page" },
  staticPage("Home", "home"),
  { name: "Home (2021 data caveat)", route: async () => "/2021/home" },
  staticPage("Overview", "overview"),
  { name: "Overview (finished season)", route: async () => "/2025/overview" },
  staticPage("Standings", "standings"),
  staticPage("Games", "games"),
  staticPage("Teams", "teams"),
  staticPage("Players", "players"),
  staticPage("Leaders", "leaders"),
  staticPage("Leaders (player board)", "leaders?metric=pointsScored"),
  staticPage("Leaders (team board)", "leaders?scope=teams&metric=points"),
  staticPage("Leaders (advanced board)", "leaders?scope=advanced&metric=per"),
  staticPage("Compare", "compare"),
  // An opened comparison needs two real teams or players of the season, so it reads the first two from the API.
  {
    name: "Compare (two teams)",
    route: async (page, season) => {
      const { teams } = await (await page.request.get(`http://localhost:3000/api/seasons/${season}/teams`)).json();
      return `/${season}/compare?teamA=${teams[0].clubCode}&teamB=${teams[1].clubCode}`;
    },
  },
  {
    name: "Compare (two players)",
    route: async (page, season) => {
      const { players } = await (await page.request.get(`http://localhost:3000/api/seasons/${season}/season-stats?phase=RS&mode=perGame&limit=2&qualified=true`)).json();
      return `/${season}/compare?view=players&playerA=${players[0].personKey}&playerB=${players[1].personKey}`;
    },
  },
  // Two clubs that have met, so the series header, the strip, the chart and the lists are measured: the first club of the season and its
  // first opponent (or the second club when the season has no games yet).
  {
    name: "Head-to-head",
    route: async (page, season) => {
      const { teams } = await (await page.request.get(`http://localhost:3000/api/seasons/${season}/teams`)).json();
      const { games } = await (await page.request.get(`http://localhost:3000/api/seasons/${season}/teams/${teams[0].clubCode}/games?limit=100&order=asc`)).json();
      const game = games[0];
      const other = game ? (game.localTeam.clubCode === teams[0].clubCode ? game.roadTeam : game.localTeam) : teams[1];
      return `/${season}/compare/head-to-head?teamA=${teams[0].clubCode}&teamB=${other.clubCode}`;
    },
  },
  staticPage("Records", "records"),
  staticPage("Records (player seasons)", "records?type=player&metric=pointsScored"),
  staticPage("Records (team games)", "records?type=teamgame&metric=netRating"),
  staticPage("Postseason", "postseason"),
  detailPage("Game detail", "games", 'a[href*="/games/"]'),
  detailPage("Team page", "teams", 'a[href*="/teams/"]'),
  detailPage("Player page", "players", 'main a[href*="/players/"]'),
];

test.use({ viewport: { width: 320, height: HEIGHT } });

for (const { name, route } of PAGES) {
  test(`${name} does not scroll sideways at 320px`, async ({ page }) => {
    test.setTimeout(60_000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const season = await seasonSlug(page);
    await page.goto(await route(page, season));
    // Pages that load their data first show only a loading state, with no heading, until it arrives.
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".loading, [aria-busy=\"true\"]")).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByText(/^(Something went wrong on this page|Could not load)/)).toHaveCount(0);
    expect(errors).toEqual([]);
    const overflow = await findPageOverflow(page);
    expect(overflow.scrollWidth, `wider than the screen: ${overflow.offenders.join("; ")}`).toBeLessThanOrEqual(overflow.clientWidth);
  });
}
