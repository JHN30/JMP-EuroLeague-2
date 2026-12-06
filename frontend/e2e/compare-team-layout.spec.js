import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

// The Statistics, Rosters and Trends tabs of an opened team comparison: data checks only.
const API = "http://localhost:3000/api/seasons";
async function liveSeason(page) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  const { teams } = await (await page.request.get(`${API}/${code}/teams`)).json();
  return { slug, code, teams };
}

async function openTab(page, slug, teams, tab) {
  await page.goto(`/${slug}/compare?teamA=${teams[0].clubCode}&teamB=${teams[1].clubCode}`);
  await page.getByRole("tab", { name: tab, exact: true }).click({ timeout: 30_000 });
}

test("every statistic is one row with both clubs' places, the better side marked and counted", async ({ page }) => {
  test.setTimeout(60_000);
  const { slug, teams } = await liveSeason(page);
  await openTab(page, slug, teams, "Statistics");
  const panel = page.getByRole("region", { name: "Statistics compared" });
  await expect(panel.locator("li").first()).toBeVisible({ timeout: 30_000 });
  const rows = await panel.locator("li").evaluateAll((items) =>
    items.map((item) => ({
      better: item.dataset.better ?? null,
      ranks: [...item.querySelectorAll("[title$=' clubs']")].map((rank) => rank.textContent.trim()),
      marked: [...item.querySelectorAll(".text-primary")].length,
    })),
  );
  expect(rows.length).toBeGreaterThan(20);
  for (const row of rows) {
    expect(row.ranks.length).toBe(2);
    for (const rank of row.ranks) expect(rank).toMatch(/^\d+(st|nd|rd|th)$/);
    // The better side's number is the one in the primary colour; a level row or pace marks neither.
    expect(row.marked).toBe(row.better === "a" || row.better === "b" ? 1 : 0);
  }
  const count = (side) => rows.filter((row) => row.better === side).length;
  const level = count("level");
  await expect(panel.getByTestId("stats-summary")).toHaveText(new RegExp(` better on ${count("a")} · .+ better on ${count("b")}${level ? ` · ${level} level` : ""}$`));
});

test("the Trends tab has each club's record by type of game and its results against the common opponents", async ({ page }) => {
  test.setTimeout(60_000);
  const { slug, teams } = await liveSeason(page);
  await openTab(page, slug, teams, "Trends");
  const types = page.getByRole("region", { name: "Game types" });
  test.skip((await page.getByText("Not enough games played").count()) > 0, "too few games for a trend yet");
  await expect(types.locator("li").first()).toBeVisible({ timeout: 30_000 });
  // Close and one-sided games always; the top and bottom halves when the season has one regular-season table.
  // The name before its tip's text.
  const labels = (await types.locator("li > span:first-child").allInnerTexts()).map((label) => label.split("\n")[0].trim());
  expect(labels.slice(0, 2)).toEqual(["Close games (5 or fewer)", "Decided by 15+"]);
  if (labels.length > 2) expect(labels.slice(2).map((label) => label.replace(/\d+/, "N"))).toEqual(["Against the top N", "Against the bottom N"]);
  for (const record of await types.locator("li > span:not(:first-child)").allInnerTexts()) expect(record).toMatch(/^(\d+-\d+|—)$/);

  // Every common opponent is a row with each club's margins; the summary counts the rows each club did better on.
  const common = page.getByRole("region", { name: "Common opponents" });
  const rows = common.locator("li");
  if ((await rows.count()) === 0) {
    await expect(common).toContainText("have not played the same opponent");
    return;
  }
  const count = await rows.count();
  const better = await rows.evaluateAll((items) => items.map((item) => item.dataset.better ?? null));
  for (const margins of await rows.locator("span[title]").allInnerTexts()) expect(margins).toMatch(/^[+−]\d+$/);
  const level = better.filter((side) => side === null).length;
  await expect(common.getByTestId("common-summary")).toHaveText(
    new RegExp(`^Against ${count === 1 ? "1 common opponent" : `${count} common opponents`}: .+ better on ${better.filter((side) => side === "a").length}, .+ on ${better.filter((side) => side === "b").length}${level ? `, ${level} level` : ""}$`),
  );
});

test("the Rosters tab compares the squads, the positions and the continuity, with the players who have not played folded away", async ({ page }) => {
  test.setTimeout(90_000);
  const { slug, teams } = await liveSeason(page);
  await openTab(page, slug, teams, "Rosters");
  const profile = page.getByRole("region", { name: "Rosters compared" });
  await expect(profile.locator("li").first()).toBeVisible({ timeout: 30_000 });
  // Continuity once last season's rosters are in: a share of minutes for each club.
  const continuity = profile.locator("li", { hasText: "Continuity" });
  await expect(continuity).toHaveCount(1, { timeout: 30_000 });
  await expect(continuity).toHaveText(/\d+%.*\d+%$/);

  // Guards, forwards and centers, each with both clubs' best player and the group's facts.
  const positions = page.getByRole("region", { name: "Position matchups" }).locator("li");
  await expect(positions).toHaveCount(3);
  const matchup = positions.getByRole("link").first();
  if (await matchup.count()) await expect(matchup).toHaveAttribute("href", /\/compare\?view=players&playerA=[^&]+&playerB=[^&]+$/);

  // A roster's players with no games sit under a button that shows them, and hides them again.
  const toggle = page.getByRole("button", { name: /^Show \d+ who haven't played$/ }).first();
  if (await toggle.count()) {
    const hidden = Number((await toggle.textContent()).match(/\d+/)[0]);
    // The panel is found by either label, so it stays the same once the button reads "Hide".
    const table = page.locator("main .panel", { has: page.getByRole("button", { name: /who haven't played$/ }) }).first().locator("tbody tr");
    const before = await table.count();
    await toggle.click();
    await expect(table).toHaveCount(before + hidden);
    await page.getByRole("button", { name: `Hide the ${hidden} who haven't played` }).click();
    await expect(table).toHaveCount(before);
  }
});
