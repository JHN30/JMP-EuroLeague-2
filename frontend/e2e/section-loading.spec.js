import { expect, test } from "@playwright/test";

test.beforeAll(async ({ request }) => {
  const health = await request.get("http://localhost:3000/api/health");
  expect((await health.json()).target).toBe("local");
});

// Use Vite's source module names to check *when* a view loads. Byte counts come from the production build.
function recordModules(page) {
  const modules = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/src/")) modules.push(path.split("/").at(-1).replace(/\.jsx?$/, ""));
  });
  return modules;
}

const tab = (page, name) => page.getByRole("tab", { name, exact: true });

async function ready(page, name) {
  await expect(tab(page, name)).toHaveAttribute("aria-selected", "true", { timeout: 20_000 });
  await expect(page.locator("main [aria-busy=true]")).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator("main [role=alert]")).toHaveCount(0);
}

const compareBodies = ["CompareTeamOverview", "ComparePlayerOverview", "CompareTeamStats", "ComparePlayerStats",
  "CompareRosters", "CompareTeamTrends", "ComparePlayerTrends"];

test("a stalled team route shows a loading status without fetching other pages' skeletons", async ({ page }) => {
  const modules = recordModules(page);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route(/\/teams\/TeamPage(?:Skeleton)?\.jsx(?:\?|$)/, async (route) => {
    await held;
    await route.continue();
  });
  try {
    await page.goto("/2025/teams/MAD", { waitUntil: "domcontentloaded" });
    const loading = page.getByRole("status", { name: "Loading page" });
    await expect(loading.locator(".skeleton").first()).toBeVisible();
    await expect.poll(() => modules).toContain("TeamPageSkeleton");
    expect(modules.filter((name) => name.endsWith("Skeleton") && name !== "Skeleton")).toEqual(["TeamPageSkeleton"]);
  } finally {
    release();
  }
  await ready(page, "Overview");
});

for (const [url, selected, required, deferred] of [
  ["/2025/teams/MAD", "Overview", ["TeamPage"], ["TeamAdvancedSection", "TeamRosterSection", "TeamShootingSection", "chartSetup", "ShootingStudio"]],
  ["/2025/players/003733", "Overview", ["PlayerOverviewSection", "chartSetup"], ["PlayerCareerSection", "PlayerShootingSection", "PlayerAdvancedSection", "ShootingStudio"]],
  ["/2025/players/003733?tab=statistics", "Statistics", ["PlayerStatisticsSection"], ["PlayerOverviewSection", "PlayerCareerSection", "chartSetup", "ShootingStudio"]],
  ["/2025/games/1", "Overview", ["OverviewTab", "chartSetup"], ["RotationsTab", "TeamComparisonTab", "ShootingStudio", "NativeGame"]],
  ["/2025/games/1?tab=box-score", "Box score", ["GameDetailPage"], ["OverviewTab", "gameFlow", "chartSetup", "ShootingStudio"]],
  ["/2025/games/1?tab=rotations", "Rotations", ["RotationsTab"], ["OverviewTab", "TeamComparisonTab", "ShootingStudio", "chartSetup"]],
  ["/2025/standings", "Table", ["StandingsTable"], ["RaceView", "AdvancedStandingsView", "chartSetup"]],
  ["/2025/standings?mode=race", "Race", ["RaceView"], ["AdvancedStandingsView", "chartSetup"]],
  ["/2025/compare", "Teams", ["ComparisonsPage"], compareBodies],
  ["/2025/compare?teamA=MAD&teamB=OLY", "Overview", ["CompareTeamOverview"], compareBodies],
  ["/2025/compare?view=players&playerA=003527&playerB=003733", "Overview", ["ComparePlayerOverview"], compareBodies],
  ["/2025/compare?view=players&playerA=003527&playerB=003733&tab=trends", "Trends", ["ComparePlayerTrends"], compareBodies],
]) {
  test(`cold ${url} loads only the selected view's heavy modules`, async ({ page }) => {
    const modules = recordModules(page);
    await page.goto(url);
    await ready(page, selected);
    expect(modules).toEqual(expect.arrayContaining(required));
    expect(modules.filter((name) => deferred.includes(name) && !required.includes(name))).toEqual([]);
    if (required.includes("chartSetup")) await expect(page.locator("main canvas").first()).toBeVisible();
  });
}

test("a slow Advanced import leaves the team tabs usable and cannot replace a later choice", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  const modules = recordModules(page);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route(/\/TeamAdvancedSection\.jsx(?:\?|$)/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/2025/teams/MAD");
  await ready(page, "Overview");
  expect(modules).not.toContain("TeamAdvancedSection");
  const panel = page.locator("#team-panel");
  const advanced = tab(page, "Advanced");
  try {
    await advanced.focus();
    await advanced.press("Enter");
    await expect.poll(() => modules).toContain("TeamAdvancedSection");
    await expect(advanced).toHaveAttribute("aria-selected", "true");
    await expect(panel).toBeFocused();
    await expect(panel.getByRole("status", { name: "Loading advanced statistics" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Real Madrid", exact: true })).toBeVisible();
    await tab(page, "Overview").click();
    await ready(page, "Overview");
  } finally {
    release();
  }
  await expect.poll(() => modules).toContain("RatingsChart");
  await expect(panel).toHaveAccessibleName(/Overview/);
  await advanced.click();
  await ready(page, "Advanced");
  await expect(panel.locator("canvas").first()).toBeVisible();
  await tab(page, "Overview").click();
  await advanced.click();
  await expect(panel.locator("canvas").first()).toBeVisible();
  expect(modules.filter((name) => name === "TeamAdvancedSection")).toHaveLength(1);
});
