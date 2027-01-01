import { test, expect } from "@playwright/test";
import { SEASON, mockGameApi } from "./support/game-fixtures";
import { HEIGHT } from "./support/layout";

const base = { fastbreak: false, secondChance: false, pointsOffTurnover: false, periodNumber: 4 };
const MANY = Array.from({ length: 140 }, (_, index) => ({
  ...base,
  eventOrdinal: index + 1,
  periodNumber: 1 + Math.floor(index / 40),
  markerTime: "05:00",
  playType: "FTM",
  clubCode: index % 2 ? "A" : "B",
  playerName: "WATERS, NATE",
  playInfo: "Free Throw In (1/2)",
  pointsA: index,
  pointsB: index,
}));

const log = (page) => page.locator(".panel").filter({ has: page.getByRole("heading", { name: "Play-by-play" }) });
const rows = (page) => log(page).locator(".divide-y > div");
const select = (page, name) => page.getByRole("combobox", { name, exact: true });

test("the Event type and Period filters narrow the play-by-play list", async ({ page }) => {
  await mockGameApi(page, { playByPlay: { events: MANY } });
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto(`/${SEASON}/games/1`);
  await page.getByRole("tab", { name: "Play-by-play", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Play-by-play", exact: true })).toHaveAttribute("aria-selected", "true");

  await select(page, "Event type").selectOption("scoring");
  await select(page, "Period").selectOption("2");
  await expect(log(page).locator(".stat-badge").first()).toHaveText("40 events");
  await expect(rows(page)).toHaveCount(40);
});
