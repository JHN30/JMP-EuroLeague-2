import { test, expect } from "@playwright/test";

const SEASON = "2025";
const CLUB = "TMA";

const measures = {
  points: 160,
  fieldGoalsMade2: null,
  fieldGoalsAttempted2: null,
  fieldGoalsMade3: 0,
  fieldGoalsAttempted3: 4,
  freeThrowsMade: 20,
  freeThrowsAttempted: 25,
  fieldGoalsMadeTotal: null,
  fieldGoalsAttemptedTotal: null,
  totalRebounds: 60,
  defensiveRebounds: 40,
  offensiveRebounds: 20,
  assistances: null,
  steals: 12,
  turnovers: 0,
  blocksFavour: 4,
  blocksAgainst: 2,
  foulsCommited: 30,
  foulsReceived: 28,
  valuation: 180,
};

test("keeps missing team-stat measures distinct from valid zeroes", async ({ page }) => {
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === "/api/seasons") {
      return route.fulfill({ json: { seasons: [{ seasonCode: SEASON, name: "2025-26" }] } });
    }
    if (path === `/api/seasons/${SEASON}/teams/${CLUB}`) {
      return route.fulfill({ json: { team: { clubCode: CLUB, name: "Team A", abbreviatedName: "TMA" } } });
    }
    if (path === `/api/seasons/${SEASON}/phases`) {
      return route.fulfill({ json: { phases: [{ code: "RS", name: "Regular season" }] } });
    }
    if (path === `/api/seasons/${SEASON}/phases/RS/standings`) {
      return route.fulfill({ json: { round: 1, standings: [] } });
    }
    if (path === `/api/seasons/${SEASON}/teams/${CLUB}/roster`) {
      return route.fulfill({ json: { registrations: [], pagination: { hasMore: false } } });
    }
    if (path === `/api/seasons/${SEASON}/teams/${CLUB}/games`) {
      return route.fulfill({ json: { games: [], pagination: { hasMore: false } } });
    }
    if (path === `/api/seasons/${SEASON}/teams/${CLUB}/team-stats`) {
      return route.fulfill({
        json: {
          phaseCode: "RS",
          gamesPlayed: 2,
          own: measures,
          opponent: { ...measures, points: 150, turnovers: 6, freeThrowsMade: 18 },
        },
      });
    }
    return route.fulfill({ status: 404, json: { error: "Unexpected test request" } });
  });

  await page.goto(`/${SEASON}/teams/${CLUB}?phase=RS`);
  await page.getByRole("tab", { name: "Statistics", exact: true }).click();

  // The Statistics tab groups its rows in labelled regions. 160 points in two games is a real 80.0; 0 threes made of 4 is a real
  // 0.0%, while twos with no makes recorded are missing (a dash). Assists are missing too.
  const scoring = page.getByRole("region", { name: "Scoring" });
  await expect(scoring.getByText("80.0", { exact: true }).first()).toBeVisible();
  await expect(scoring.getByText("0.0%", { exact: true }).first()).toBeVisible();
  await expect(scoring.getByText("—", { exact: true }).first()).toBeVisible();

  const playmaking = page.getByRole("region", { name: "Playmaking" });
  await expect(playmaking.getByText("—", { exact: true }).first()).toBeVisible();

  const cells = (region, stat) => region.getByRole("row", { name: new RegExp("^" + stat) }).getByRole("cell");
  await expect(cells(scoring, "Points").nth(2)).toHaveText("+5.0");
  await expect(cells(scoring, "FT %").nth(2)).toHaveText("+8.0 pp");
  await expect(cells(scoring, "3PT %").nth(2)).toHaveText("0.0 pp");
  await expect(cells(scoring, "2PT %").nth(2)).toHaveText("—");
  await expect(cells(playmaking, "Turnovers").nth(2).locator("span")).toHaveClass(/text-success/);
  await expect(cells(playmaking, "Turnovers").nth(2)).toHaveText("-3.0");

  // The Shooting tab maps real shots from played games; this club has no games, so it says so.
  await page.getByRole("tab", { name: "Shooting", exact: true }).click();
  await expect(page.getByText("No played games yet in the Regular season to map shot locations from.")).toBeVisible();
});
