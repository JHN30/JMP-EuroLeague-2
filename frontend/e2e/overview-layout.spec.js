import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug, mockLayoutImages } from "./support/layout";

test.beforeEach(async ({ page }) => { await mockLayoutImages(page); });

// The live season shows the hero cards; a finished season (2025) shows the Road to the title and a second leaders group.
const FINISHED = "2025";

async function openOverview(page, season) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const live = await seasonSlug(page);
  await page.goto(`/${season ?? live}/overview`);
  await expect(page.getByRole("heading", { name: "Defining games" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".loading, [aria-busy=\"true\"]")).toHaveCount(0, { timeout: 15_000 });
}

const panel = (page, title) => page.locator(".panel", { has: page.getByRole("heading", { name: title }) });
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("the scoring chart is summed up by its highest, lowest and latest round", async ({ page }) => {
  await openOverview(page, FINISHED);
  const items = panel(page, "Scoring through the season").locator("dl > div");
  await expect(items).toHaveCount(3);

  const figures = await items.evaluateAll((els) =>
    els.map((el) => ({
      label: el.querySelector("dt").textContent.trim(),
      value: Number(el.querySelector("dd").textContent),
      round: el.querySelectorAll("dd")[1].textContent.trim(),
    })),
  );
  expect(figures.map((figure) => figure.label)).toEqual(["Highest", "Lowest", "Latest"]);
  for (const figure of figures) {
    expect(figure.round).toMatch(/^(Round \d+|(Regular Season|Play-In|Playoffs|Final Four)( · round \d+)?)$/);
  }
  // Rounds are numbered on into the postseason; the chart names those points by phase, never "Round 45".
  expect(figures[2].round).toMatch(/^Final Four/);
  for (const figure of figures) expect(figure.round).not.toMatch(/^Round (3[5-9]|[4-9]\d)$/);
  const [highest, lowest, latest] = figures.map((figure) => figure.value);
  expect(highest).toBeGreaterThanOrEqual(latest);
  expect(latest).toBeGreaterThanOrEqual(lowest);
});

test("the leader card opens the leader's page and the scoring card the club with the most points per game", async ({ page }) => {
  // The page's own league team totals, so the test ranks the same phase the card does.
  const teamStats = page.waitForResponse((response) => /\/seasons\/[^/]+\/team-stats\?/.test(response.url()) && response.ok());
  await openOverview(page);
  const hero = page.getByTestId("season-hero-kpis");
  test.skip((await hero.count()) === 0, "the default season is finished, so there are no hero cards");
  const chips = hero.locator(".title-team, .team-stat");
  await expect(chips).toHaveCount(3);
  await expect(chips.nth(1).locator(".label")).toHaveText("Most points per game");

  let top = null;
  for (const team of (await (await teamStats).json()).teams) {
    const pointsPerGame = Number(team.own?.points) / Number(team.gamesPlayed);
    if (Number(team.gamesPlayed) && Number.isFinite(pointsPerGame) && (top === null || pointsPerGame > top.pointsPerGame)) top = { team, pointsPerGame };
  }
  expect(top).not.toBeNull();

  const hrefs = await chips.evaluateAll((els) => els.map((el) => el.getAttribute("href")));
  await expect(chips.nth(2)).toContainText("Fewest allowed per game");
  expect(hrefs[0]).toMatch(/\/teams\/[^/]+$/);
  expect(hrefs[1]).toMatch(new RegExp(`/teams/[a-z0-9-]+-${escapeRegExp(top.team.clubCode.toLowerCase())}$`));
  await expect(chips.nth(1).locator(".value")).toHaveText(top.pointsPerGame.toFixed(1));
});

test("the final opens the box score and all six categories share unique player profiles by phase", async ({ page }) => {
  const finals = [];
  page.on("request", req => {
    const url = new URL(req.url());
    if (url.pathname.endsWith("/games") && url.searchParams.get("phase") === "FF") finals.push(url.href);
  });
  await openOverview(page, FINISHED);
  await expect(page.locator(".marquee")).toHaveAttribute("href", /games\/.*406$/);
  expect(finals).toHaveLength(1);
  const lineup = page.locator(".lineup");
  await expect(lineup.locator(".figures b")).toHaveCount(6);
  await expect(lineup.locator(".starter")).toHaveCount(5);
  await expect(lineup.locator(".starter").first()).toContainText("PIR");
  await page.getByRole("tablist", { name: "Leaders by phase" }).getByText("Final Four").click();
  await expect(lineup.locator(".starter")).toHaveCount(4);
  await expect(lineup.locator(".figures b")).toHaveCount(6);
  await expect(lineup).toContainText("1 game");
});
