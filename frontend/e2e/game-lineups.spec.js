import { test, expect } from "@playwright/test";
import { LINEUPS, SEASON, mockGameApi, rosterBox } from "./support/game-fixtures";

async function openLineups(page) {
  await page.getByRole("tab", { name: "Rotations", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Five-man units" })).toBeVisible();
}

function lineupsBlock(page, teamName) {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Five-man units" }) })
    .locator("div.panel", { hasText: teamName });
}

test("each team lists the units that played at least two minutes together, most minutes first", async ({ page }) => {
  await mockGameApi(page, { boxScore: rosterBox(), lineups: LINEUPS });
  await page.goto(`/${SEASON}/games/1`);
  await openLineups(page);

  await expect(page.getByLabel("Minimum minutes")).toHaveValue("2");

  const teamA = lineupsBlock(page, "Team A").locator("tbody tr");
  // The 30-second unit is below the default minimum.
  await expect(teamA).toHaveCount(2);
  await expect(teamA.nth(0)).toContainText("ONE, AL");
  await expect(teamA.nth(0)).toContainText("FIVE, ABBY");
  await expect(teamA.nth(0).locator("td").nth(1)).toHaveText("25:00");
  await expect(teamA.nth(0).locator("td").nth(2)).toHaveText("60");
  await expect(teamA.nth(0).locator("td").nth(3)).toHaveText("50");
  await expect(teamA.nth(0).locator("td").nth(4)).toHaveText("40");
  await expect(teamA.nth(0).locator("td").nth(5)).toHaveText("+10");
  await expect(teamA.nth(0).locator("td").nth(6)).toHaveText("+14.4");
  await expect(teamA.nth(1)).toContainText("SIX, ABEL");
  await expect(teamA.nth(1).locator("td").nth(5)).toHaveText("-3");
  await expect(teamA.nth(1).locator("td").nth(6)).toHaveText("-21.4");

  await expect(lineupsBlock(page, "Team B").locator("tbody tr")).toHaveCount(2);
  // Players link to their pages, with names from the box score.
  await expect(teamA.nth(0).getByRole("link", { name: "ONE, AL" })).toHaveAttribute("href", `/${SEASON}/players/al-one-a1`);
});

test("the minimum-minutes filter changes the rows", async ({ page }) => {
  await mockGameApi(page, { boxScore: rosterBox(), lineups: LINEUPS });
  await page.goto(`/${SEASON}/games/1`);
  await openLineups(page);

  const teamA = lineupsBlock(page, "Team A").locator("tbody tr");
  await page.getByLabel("Minimum minutes").selectOption({ label: "4+ minutes" });
  await expect(teamA).toHaveCount(1);
  await expect(teamA.first().locator("td").nth(1)).toHaveText("25:00");

  // With every stint, a unit without possessions shows dashes instead of zero ratings.
  await page.getByLabel("Minimum minutes").selectOption({ label: "All stints" });
  await expect(teamA).toHaveCount(3);
  const shortest = teamA.nth(2);
  await expect(shortest.locator("td").nth(1)).toHaveText("0:30");
  await expect(shortest.locator("td").nth(6)).toHaveText("—");
});
