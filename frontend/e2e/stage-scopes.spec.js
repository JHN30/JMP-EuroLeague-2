import { test, expect } from "@playwright/test";

// Each stage reads its own advanced statistics scope: the regular season "RS", the Top 16 "TS", and every knockout stage (Play-In,
// Playoffs, Final Four) the postseason "PS". 2025-26 has no Top 16; 2012-13 has one.
const API = "http://localhost:3000/api";

test.use({ viewport: { width: 1280, height: 900 } });

test.beforeAll(async ({ request }) => {
  const health = await (await request.get(`${API}/health`)).json();
  expect(health.target).toBe("local");
});

// The scope of the first advanced-standings request the page makes.
function advancedStandingsScope(page) {
  return page
    .waitForRequest((request) => /\/api\/seasons\/[^/]+\/advanced\/standings/.test(request.url()), { timeout: 30_000 })
    .then((request) => new URL(request.url()).searchParams.get("scope"));
}

for (const [season, phase, scope] of [["2025", "PO", "PS"], ["2012", "TS", "TS"]]) {
  test(`the ${season} team leaders read the ${scope} ratings for ${phase}`, async ({ page }) => {
    const requested = advancedStandingsScope(page);
    await page.goto(`/${season}/leaders?scope=teams&phase=${phase}`);
    expect(await requested).toBe(scope);
    // The note about postseason ratings shows only for a knockout stage.
    const note = page.getByText("cover the whole postseason together");
    await expect(page.getByRole("tab", { name: "Teams", exact: true })).toHaveAttribute("aria-selected", "true");
    if (scope === "PS") await expect(note).toBeVisible({ timeout: 30_000 });
    else await expect(note).toHaveCount(0);
  });
}
