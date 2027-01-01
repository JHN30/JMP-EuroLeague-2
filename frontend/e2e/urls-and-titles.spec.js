import { test, expect } from "@playwright/test";

for (const width of [1440]) {
  test(`changing seasons from a game opens Home and Back restores the game at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/2026/games/178?round=18#box-score");
    await expect(page).toHaveURL(/\/2026\/games\/[^/]+-178\?round=18#box-score$/);
    const originalGame = page.url();
    await page.getByRole("combobox", { name: "Selected season" }).selectOption("2025");
    await expect(page).toHaveURL("/2025/home");
    await expect(page).toHaveTitle("Home | JMP EuroLeague");
    await page.goBack();
    await expect(page).toHaveURL(originalGame);
    await expect(page).toHaveTitle(/Barcelona.*Virtus/);
  });
}

const TABS = [
  { name: "Home", path: "home" },
  { name: "Overview", path: "overview" },
  { name: "Standings", path: "standings" },
  { name: "Games", path: "games" },
  { name: "Teams", path: "teams" },
  { name: "Players", path: "players" },
  { name: "Leaders", path: "leaders" },
  { name: "Records", path: "records" },
  { name: "Compare", path: "compare" },
  { name: "Postseason", path: "postseason" },
];

test("every section has its own address and a tab title of the form 'Page | JMP EuroLeague'", async ({ page }) => {
  await page.goto("/2025/home");
  const sections = page.getByRole("navigation", { name: "Sections" });
  for (const tab of TABS) {
    await sections.getByRole("link", { name: tab.name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp("/2025/" + tab.path + "$"));
    await expect(page).toHaveTitle(tab.name + " | JMP EuroLeague");
    // The tab of the page being shown is the current one, Records included.
    await expect(sections.getByRole("link", { name: tab.name, exact: true })).toHaveAttribute("aria-current", "page");
  }
});

test("the season root and the old addresses lead to the new ones, keeping the query", async ({ page }) => {
  await page.goto("/2025");
  await expect(page).toHaveURL(/\/2025\/home$/);

  await page.goto("/2025/statistics?scope=teams&metric=points");
  await expect(page).toHaveURL(/\/2025\/leaders\?scope=teams&metric=points$/);

  await page.goto("/2025/comparisons?view=players");
  await expect(page).toHaveURL(/\/2025\/compare\?view=players$/);

  await page.goto("/2025/comparisons/head-to-head?teamA=OLY&teamB=MAD");
  await expect(page).toHaveURL(/\/2025\/compare\/head-to-head\?teamA=OLY&teamB=MAD$/);
});

test("an address with the season code in it ('E2025') shows the year only, whatever page it names", async ({ page }) => {
  await page.goto("/E2025/standings?phase=PO");
  await expect(page).toHaveURL(/\/2025\/standings\?phase=PO$/);

  // Both an old page name and the old season form at once.
  await page.goto("/E2025/playoffs");
  await expect(page).toHaveURL(/\/2025\/postseason$/);

  // The site root lands on a current season's Home, written as a year.
  await page.goto("/");
  await expect(page).toHaveURL(/\/20\d\d\/home$/);
  await expect(page.getByRole("combobox", { name: "Selected season" })).toBeVisible();
});
