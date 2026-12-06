import { test, expect } from "@playwright/test";
import { veteranPlayer } from "./support/player";

// The player page's Statistics tab. The data is live; the not-ranked case is mocked.
const STATS = /\/api\/seasons\/[^/]+\/season-stats\?(?=.*personKey)/;

async function openStatistics(page, href) {
  await page.goto(href);
  await page.getByRole("tab", { name: "Statistics" }).click();
  await expect(page.locator("#player-stats-panel section[aria-label=Scoring]")).toBeVisible({ timeout: 60_000 });
}

// The league ranks arrive on their own, a moment after the numbers: a rank says "of N players" in its title.
const rankCells = (page) => page.locator('#player-stats-panel li span[title*=" of "]');
const ranksLoaded = (page) => expect(rankCells(page).first()).toBeVisible({ timeout: 60_000 });

test("every group sets the player against the league average, and totals are ranked among everyone who played", async ({ page }) => {
  const { href } = await veteranPlayer(page);
  await openStatistics(page, href);
  await ranksLoaded(page);
  const panel = page.locator("#player-stats-panel");
  const groups = ["Games and impact", "Scoring", "Efficiency", "Rebounding", "Playmaking", "Defense and fouls", "Shot and point mix", "Share of the team"];
  for (const title of groups) await expect(panel.locator(`section[aria-label="${title}"]`)).toBeVisible();
  // Each group's heading names the league average column.
  await expect(panel.getByText("League avg")).toHaveCount(groups.length);

  // A compared row has two bars and the league average; games played has its number only.
  // A label with a tip also holds the tip's text for screen readers, so the label is matched from its start.
  const row = (label) =>
    panel
      .locator("li")
      .filter({ has: page.locator("span.truncate", { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }) })
      .first();
  await expect(row("Points").locator("div.rounded-full.bg-base-300")).toHaveCount(2);
  await expect(row("Points").locator("span.muted.text-left")).toHaveText(/^\d+\.\d$/);
  await expect(row("Games played").locator("div.rounded-full.bg-base-300")).toHaveCount(0);
  // The feed's attempts, shots blocked and team shares are all there.
  for (const label of ["2PT attempted", "3PT attempted", "Free throws attempted", "Shots blocked", "3PT att. per 100 poss."]) await expect(row(label)).toBeVisible();

  // Free throw rate is attempts, not makes.
  await row("Free throw rate").locator("[tabindex='0']").hover();
  await expect(page.getByRole("tooltip")).toHaveText(/Free throw attempts per field goal attempt/);

  // Season totals: whole numbers, ranked among everyone who played.
  await page.getByRole("tablist", { name: "Stats mode" }).getByRole("tab", { name: "Accumulated" }).click();
  await expect(panel.getByText(/Totals are ranked and averaged among all \d+ players who played/)).toBeVisible({ timeout: 60_000 });
  await expect(row("Points").locator("span.text-right")).toHaveText(/^[\d,]+$/);
  await expect(row("Points").locator('span[title*=" of "]')).toBeVisible();
});

test("a player under the league minimum shows the not-ranked notice and dashes on the ranked rows", async ({ page }) => {
  test.setTimeout(120_000);
  const { href } = await veteranPlayer(page);

  // A player under the league's minimum games: the notice, and "too few games" on the ranked rows.
  await page.route(STATS, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    for (const entry of json.players ?? []) {
      entry.qualified = false;
      entry.isCalculated = true;
      entry.minGames = 10;
    }
    await route.fulfill({ response, json });
  });
  await openStatistics(page, href);
  await expect(page.getByText("Not ranked per game:")).toBeVisible();
  // Once the league has loaded, ranked rows show a dash that says why.
  await expect(page.locator('#player-stats-panel li span[title="Too few games to be ranked"]').first()).toBeVisible({ timeout: 60_000 });
});
