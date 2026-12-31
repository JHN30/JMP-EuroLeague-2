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

test("paging reuses the full log and changing filters keeps scores from hidden plays", async ({ page }) => {
  // Count only full passes over this fixture. The rendered page has 60 or 120 rows.
  await page.addInitScript((size) => {
    window.logPasses = { map: 0, filter: 0 };
    for (const method of ["map", "filter"]) {
      const original = Array.prototype[method];
      Array.prototype[method] = function counted(...args) {
        if (this.length === size && this[0]?.eventOrdinal === 1) window.logPasses[method] += 1;
        return original.apply(this, args);
      };
    }
  }, MANY.length);
  const passes = () => page.evaluate(() => window.logPasses);
  const events = MANY.map((event, index) =>
    index % 2 ? { ...event, playType: "TO", pointsA: null, pointsB: null } : event,
  );
  await mockGameApi(page, { playByPlay: { events } });
  await page.goto(`/${SEASON}/games/1`);
  await page.getByRole("tab", { name: "Play-by-play", exact: true }).click();
  await expect(rows(page)).toHaveCount(60);
  const first = await passes();
  expect(first.map).toBeGreaterThan(0);
  expect(first.filter).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Show 60 more" }).click();
  await expect(rows(page)).toHaveCount(120);
  await expect(rows(page).last()).toContainText("20:20");
  expect(await passes()).toEqual(first);

  await select(page, "Team").selectOption("A");
  await expect(rows(page)).toHaveCount(60);
  await expect(rows(page).first()).toContainText("138:138");
  await expect(rows(page).last()).toContainText("20:20");
  const afterFilter = await passes();
  expect(afterFilter.map).toBe(first.map);
  expect(afterFilter.filter).toBeGreaterThan(first.filter);
});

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
