import { test, expect } from "@playwright/test";
import { HEIGHT } from "./support/layout";

// The race on the Postseason page, on the live data of the season in progress (2026) and the one before it (2025).

test("a single game near a cutoff keeps both clubs and both links above the bracket", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  // Some real rounds have no qualifying pair. Give this layout check a sixth vs seventh
  // fixture outside the live window and keep the real standings and bracket calculations.
  const api = "http://localhost:3000/api/seasons/2026";
  const { standings } = await (await page.request.get(api + "/phases/RS/standings")).json();
  const club = position => ({ clubCode: standings.find(row => row.basic.position === position).clubCode });
  await page.route("**/api/seasons/2026/games?*", route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("phase") !== "RS" || params.get("status") !== "scheduled") return route.fallback();
    const game = {
      gameCode: 9999, phaseCode: "RS", roundNumber: 20, played: false, status: "scheduled",
      scheduledAt: new Date(Date.now() + 86_400_000).toISOString(), localTeam: club(6), roadTeam: club(7),
    };
    return route.fulfill({ json: { games: [game], pagination: { hasMore: false } } });
  });
  await page.goto("/2026/postseason");
  await expect(page.getByRole("heading", { name: "Qualification race" })).toBeVisible({ timeout: 45_000 });
  const list = page.getByRole("list", { name: "Games that move the bracket" });
  const feature = list.getByRole("listitem", { name: "Featured game" });
  await expect(feature.locator(".team")).toHaveCount(2);
  await expect(feature).toContainText("#6 ·");
  await expect(feature).toContainText("#7 ·");
  await expect(feature.locator(".event-body")).toHaveAttribute("href", /\/games\/.*9999$/);
  await expect(feature.getByRole("link", { name: "Compare teams" })).toHaveAttribute("href",
    `/2026/compare?view=teams&teamA=${club(6).clubCode}&teamB=${club(7).clubCode}&game=9999`);
  expect((await list.boundingBox()).y).toBeLessThan((await page.locator(".bk-grid").boundingBox()).y);

  // A finished season has no next round.
  await page.goto("/2025/postseason");
  await expect(page.getByText(/are the champions/)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole("list", { name: "Games that move the bracket" })).toHaveCount(0);
});

test("on phones the bracket opens one stage and Escape restores keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/2025/postseason");
  const tabs = page.getByRole("group", { name: "Bracket stage" });
  await expect(tabs.getByRole("button", { name: "Final", exact: true })).toHaveAttribute("aria-pressed", "true");
  await tabs.getByRole("button", { name: "Playoffs" }).click();
  const opener = page.getByRole("group", { name: "1 v 8" }).getByRole("button").first();
  await opener.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
});
