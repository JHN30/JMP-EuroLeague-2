import { test, expect } from "@playwright/test";
import { HEIGHT } from "./support/layout";

// Home and the Overview read the season's format (GET /seasons/:season/format): its stages, their descriptions and the season's status.
// These use the real local data: 2025 is finished (20 clubs, no third-place game), 2026 is under way, 2019 was cancelled after round
// 28 and 2021 had 28 cancelled games that must not show as upcoming.

const homeStatus = (page) => page.locator("main h1").locator("xpath=following-sibling::p");
const stagePanel = (page, name) =>
  page.locator(".stage-path > li", { has: page.getByRole("heading", { level: 3, name, exact: true }) });
const stageTab = (page, name) =>
  page.getByRole("tablist", { name: "Competition stage" }).getByRole("tab", { name });

async function openOverview(page, season) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto(`/${season}/overview`);
  await expect(page.getByRole("region", { name: "Season timeline" })).toBeVisible({ timeout: 45_000 });
}

test.describe("a finished season (2025)", () => {
  test("the Overview tells its four stages from its format, with each one's results", async ({ page }) => {
    await openOverview(page, "2025");
    const panel = page.locator("#overview-stage");
    await expect(stageTab(page, "Final Four")).toHaveAttribute("aria-selected", "true");
    await expect(panel.locator('a[href*="/games/"]')).toHaveCount(1);
    await expect(panel).toContainText("Final");
    await expect(panel).not.toContainText("3rd place");
    await stageTab(page, "Regular Season").click();
    await expect(panel).toContainText(/1st.*\d+-\d+/);
    await expect(panel).not.toContainText("plays every other club");
    await stageTab(page, "Play-In").click();
    await expect(panel).toContainText("Went through");
    await stageTab(page, "Playoffs").click();
    await expect(panel.getByRole("listitem")).toHaveCount(4);
    // The season opens with how it ended, then the regular season's winner.
    await expect(page.getByRole("heading", { name: "Road to the title" })).toBeVisible();
    await expect(page.getByTestId("season-hero-kpis").locator(".label").first()).toHaveText("Regular-season winner");
    await expect(page.getByText("Season finished", { exact: true })).toHaveCount(0);
  });
});

test.describe("a season under way (2026)", () => {
  test("the Overview shows the stages still to come as not played yet", async ({ page }) => {
    await openOverview(page, "2026");
    for (const name of ["Play-In", "Playoffs", "Final Four"]) {
      await expect(stagePanel(page, name)).toContainText("Not played yet");
    }
    await expect(stagePanel(page, "Playoffs")).toContainText("Best-of-five series.");
    await expect(stagePanel(page, "Regular Season")).toContainText("Current");
    const hero = page.getByTestId("season-hero-kpis");
    await expect(hero).toContainText(/Round \d+ of 38 · \d+ left/);
    await expect(page.locator(".overview-page progress")).toHaveCount(0);
    await expect(page.locator(".overview-page")).not.toContainText("of 380 games");
  });
});

test.describe("a cancelled season (2019)", () => {
  test("Home says it was cancelled and lists no upcoming games", async ({ page }) => {
    await page.goto("/2019/home");
    await expect(homeStatus(page)).toHaveText(/^Season cancelled\. Suspended after round 28/, { timeout: 30_000 });
    await expect(page.getByText("Season cancelled.", { exact: true })).toBeVisible();
  });

  test("the Overview shows only the regular season and the cancellation", async ({ page }) => {
    await openOverview(page, "2019");
    await expect(page.getByText("Season cancelled", { exact: true })).toBeVisible();
    await expect(stagePanel(page, "Regular Season")).toBeVisible();
    for (const name of ["Play-In", "Playoffs", "Final Four"]) {
      await expect(stagePanel(page, name)).toHaveCount(0);
    }
  });
});

test.describe("a season with cancelled games (2021)", () => {
  const warning = (page) => page.getByRole("complementary", { name: "2021-22 season: data caveat" });

  test("the data caveat follows page navigation and season selection", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: HEIGHT });
    await page.goto("/E2021/home");
    await expect(page).toHaveURL(/\/2021\/home$/);
    await expect(warning(page)).toHaveCount(1);
    await expect(warning(page)).toContainText("CSKA Moscow, UNICS Kazan and Zenit St Petersburg");
    await expect(warning(page)).toContainText("statistics and records may count games differently");
    await expect(warning(page)).toContainText("18 clubs and a planned 34-game regular season");
    await expect(warning(page)).toContainText("15 eligible clubs with 28 counted games each");
    const table = page.locator("section", { has: page.getByRole("heading", { name: "League table", exact: true }) });
    await expect(table).toBeVisible();
    await expect(table.getByRole("complementary")).toHaveCount(0);
    await page.locator(".app-nav").getByRole("link", { name: "Standings", exact: true }).click();
    await expect(page).toHaveURL(/\/2021\/standings$/);
    await expect(warning(page)).toHaveCount(0);
    await page.getByLabel("Selected season").first().selectOption("2022");
    await expect(page).toHaveURL(/\/2022\/standings$/);
    await expect(warning(page)).toHaveCount(0);
    await page.getByLabel("Selected season").first().selectOption("2021");
    await expect(page).toHaveURL(/\/2021\/standings$/);
    await expect(warning(page)).toHaveCount(0);
    const home = page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Home", exact: true });
    await expect(home).toHaveAttribute("href", "/2021/home");
    await home.click();
    await expect(warning(page)).toBeVisible();
  });

  test("Home shows no cancelled game as upcoming", async ({ page }) => {
    await page.goto("/2021/home");
    await expect(homeStatus(page)).toContainText("The season has finished.", { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Upcoming games" })).toHaveCount(0);
  });
});
