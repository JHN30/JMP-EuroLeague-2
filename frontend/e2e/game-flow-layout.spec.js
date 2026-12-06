import { test, expect } from "@playwright/test";
import { ADVANCED, SEASON, TEAM_FLOW, mockGameApi } from "./support/game-fixtures";
import { HEIGHT } from "./support/layout";

const crest = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>";
const PAN = { name: "Panathinaikos AKTOR Athens", abbreviatedName: "Panathinaikos", clubCode: "A", crestUrl: crest };
const CZV = { name: "Crvena Zvezda Meridianbet Belgrade", abbreviatedName: "Crvena Zvezda", clubCode: "B", crestUrl: crest };

// 70 scoring plays with lead changes and runs; with `overtime` the last ones are in two overtime periods.
function playByPlay({ overtime = false, plays = 70 } = {}) {
  const events = [];
  let home = 0;
  let road = 0;
  for (let i = 0; i < plays; i++) {
    const scoredByHome = Math.sin(i / 6) + (i % 3 === 0 ? 0.4 : -0.2) > 0;
    if (scoredByHome) home += 2;
    else road += 3;
    const last = overtime ? 6 : 4;
    events.push({
      playType: scoredByHome ? "2FGM" : "3FGM",
      clubCode: scoredByHome ? "A" : "B",
      periodNumber: Math.min(last, 1 + Math.floor((i * last) / plays)),
      markerTime: `0${9 - (i % 9)}:00`,
      eventOrdinal: i,
      pointsA: home,
      pointsB: road,
    });
  }
  return { events };
}

// The game route registered last wins over the one `mockGameApi` registers, so the page gets these clubs and this score.
async function openTab(page, tab, { game = {}, pbp = playByPlay(), mock = {} } = {}) {
  await mockGameApi(page, { playByPlay: pbp, advanced: ADVANCED, teamFlow: TEAM_FLOW, ...mock });
  await page.route(`**/api/seasons/${SEASON}/games/1`, (route) =>
    route.fulfill({
      json: {
        game: {
          gameCode: 1,
          played: true,
          phaseName: "Regular season",
          roundNumber: 12,
          scheduledAt: "2025-01-01T18:00:00Z",
          localTeam: PAN,
          roadTeam: CZV,
          localScore: 112,
          roadScore: 101,
          ...game,
        },
      },
    }),
  );
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto(`/${SEASON}/games/1`);
  await page.getByRole("tab", { name: tab, exact: true }).click();
  await expect(page.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
}

// F-07: without play-by-play the event-derived figures are unavailable, not zero; the period scores stay.
const NO_FLOW = /Lead changes, runs and the score flow aren't available/;

test("a played game without play-by-play shows Game flow as unavailable with its period scores", async ({ page }) => {
  await openTab(page, "Game flow", { pbp: { events: [] } });
  await expect(page.getByText(NO_FLOW)).toBeVisible();
  await expect(page.getByText("Lead changes", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Never led")).toHaveCount(0);
  await expect(page.getByRole("img", { name: /Running score margin/ })).toHaveCount(0);
  await expect(page.getByRole("table").first()).toBeVisible();
});

test("an archive game with no play-by-play (2000-01, game 8) shows Game flow as unavailable", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto("/2000/games/8");
  await page.getByRole("tab", { name: "Game flow", exact: true }).click();
  await expect(page.getByText(NO_FLOW)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Never led")).toHaveCount(0);
  await expect(page.getByRole("table").first()).toBeVisible();
});
