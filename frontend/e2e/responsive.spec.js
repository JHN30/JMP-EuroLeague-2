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
  staticPage("Home", "home"),
  staticPage("Overview", "overview"),
  staticPage("Standings", "standings"),
  staticPage("Games", "games"),
  staticPage("Leaders", "leaders"),
  // An opened comparison needs two real teams of the season, so it reads the first two from the API.
  {
    name: "Compare (two teams)",
    route: async (page, season) => {
      const { teams } = await (await page.request.get(`http://localhost:3000/api/seasons/${season}/teams`)).json();
      return `/${season}/compare?teamA=${teams[0].clubCode}&teamB=${teams[1].clubCode}`;
    },
  },
  staticPage("Records", "records"),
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
