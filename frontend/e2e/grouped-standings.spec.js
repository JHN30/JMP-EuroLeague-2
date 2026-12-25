import { test, expect } from "@playwright/test";
import { groupStandings } from "../src/standings/standingsGroups.js";
import { tableTiers } from "../src/lib/seasonFormat.js";
import { findPageOverflow, mockLayoutImages } from "./support/layout";

const API = "http://localhost:3000/api";

for (const width of [320, 1280]) {
  test(`advanced ranks name the metric and follow the selected round at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/2025/standings");
    await page.getByRole("tab", { name: "Advanced", exact: true }).click();
    const round = page.getByRole("combobox", { name: "Round", exact: true });
    const ranking = page.locator("#advanced-ranking");
    const table = page.locator("#advanced-standings-panel table").first();
    await expect(ranking).toBeVisible();
    const latest = await round.inputValue();
    await expect(ranking).toContainText(`Ranked by net rating through Round ${latest}`);
    await round.selectOption("3");
    await expect(table).toHaveAccessibleDescription(/Ranked by net rating through Round 3\s.*official positions/);
    expect((await ranking.boundingBox()).y).toBeLessThan((await table.boundingBox()).y);
    await page.getByRole("tab", { name: "Table", exact: true }).click();
    await expect(ranking).toHaveCount(0);
  });
}

test("phone standings show both cutoffs and support keyboard access to a club’s games", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/2025/standings");
  const title = page.getByRole("heading", { level: 1, name: "Standings", exact: true });
  await expect(title).toBeVisible();
  const phase = page.getByRole("tablist", { name: "Phase", exact: true });
  await expect(phase.getByRole("tab", { selected: true })).toHaveText("Regular Season");
  const cutoffs = page.getByTestId("standings-kpi-strip");
  await expect(cutoffs.getByRole("heading", { name: "Direct playoffs cutoff" })).toBeVisible();
  await expect(cutoffs.getByRole("heading", { name: "Play-in cutoff" })).toBeVisible();
  for (const place of ["#6", "#10"]) {
    await expect(cutoffs.locator(".boundary").getByText(place, { exact: true })).toBeInViewport();
  }
  const toggle = page.locator(".club-line .name-button").first();
  await expect(toggle).toBeInViewport();
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const games = page.locator(".club-detail .results-list a");
  await expect(games).toHaveCount(5);
  await expect(games.first()).toHaveAttribute("href", /^\/2025\/games\//);
  const latest = await games.first().getAttribute("href");
  await page.getByRole("button", { name: "Earlier games" }).click();
  await expect(games.first()).not.toHaveAttribute("href", latest);
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(games).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const name of ["GP", "W", "L", "Win %", "PF", "PA", "Diff", "Home", "Away", "Last 10"]) {
    await expect(page.getByRole("columnheader", { name, exact: true })).toBeVisible();
  }
});

test("breakdowns keep the four table views keyboard accessible", async ({ page }) => {
  await page.goto("/2025/standings?view=form");
  await expect(page.getByRole("columnheader", { name: "Longest W" })).toBeVisible();
  const breakdown = page.getByRole("combobox", { name: "Breakdown" });
  await breakdown.selectOption("margins");
  await page.getByRole("button", { name: "By score gap" }).click();
  await expect(page.getByRole("columnheader", { name: "1-5 pts", exact: true })).toBeVisible();
  await breakdown.selectOption("aheadBehind");
  await page.getByRole("button", { name: "Time in front" }).click();
  await expect(page.getByRole("columnheader", { name: "Led at half", exact: true })).toBeVisible();
  const overall = page.getByRole("tab", { name: "Overall", exact: true });
  await expect(overall).toHaveAttribute("tabindex", "0");
  await overall.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "Home", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(breakdown).toHaveValue("overview");
  await expect(page.getByRole("columnheader", { name: "Overall W–L" })).toBeVisible();
});

test("race switches between a solo track, all teams and a shareable comparison", async ({ page }) => {
  await page.goto("/2025/standings?mode=race");
  const follow = page.getByRole("combobox", { name: "Follow", exact: true });
  const compare = page.getByRole("combobox", { name: "Compare", exact: true });
  const summaries = page.locator(".round-info");
  await expect(summaries).toHaveCount(2);
  await compare.selectOption("none");
  await expect(summaries).toHaveCount(1);
  await expect(page.locator(".graph svg path")).toHaveCount(1);
  await compare.selectOption("all");
  await expect(page.locator(".graph svg path")).toHaveCount(20);
  const club = await follow.inputValue();
  const rival = await compare.locator("option").nth(2).getAttribute("value");
  expect(rival).not.toBe(club);
  await compare.selectOption(rival);
  await expect(summaries).toHaveCount(2);
  await page.getByRole("button", { name: "Previous round" }).click();
  await expect(page).toHaveURL(/step=37/);
  await page.reload();
  await expect(follow).toHaveValue(club);
  await expect(compare).toHaveValue(rival);
  await expect(page.getByRole("slider")).toHaveValue("37");
});

test("advanced headings control the direction, median comparison and club ranks", async ({ page }) => {
  await page.goto("/2025/standings?mode=advanced");
  const defense = page.getByRole("button", { name: "Sort by Defensive rating" });
  const order = page.locator("th[aria-sort]");
  const leader = page.locator(".stats-grid td.sorted").first();
  await defense.click();
  await expect(order).toHaveAttribute("aria-sort", "ascending");
  await expect(page.locator(".stats-grid th.balance")).toContainText("Def rtg vs median");
  await expect(page.locator(".stats-grid td.balance .balance-bar")).toHaveCount(20);
  const best = Number(await leader.textContent());
  await defense.click();
  await expect(order).toHaveAttribute("aria-sort", "descending");
  expect(Number(await leader.textContent())).toBeGreaterThan(best);
  await page.locator(".stats-grid .name-button").first().press("Enter");
  await expect(page.locator(".rank-list")).toContainText("Defensive rating");
  await page.getByRole("button", { name: "Results", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sort by Wins", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Rank by" })).toHaveCount(0);
});

// 2012 and 2015 are the two shapes (2015 flags qualified clubs); 2013 and 2014 match 2012.
const SEASONS = [2012, 2015];
const get = async (request, season, path) => {
  const response = await request.get(`${API}/seasons/${season}${path}`);
  expect(response.ok(), `${season}${path}`).toBe(true);
  return response.json();
};
const groupRegion = (page, name) => page.getByRole("region", { name: `Group ${name}`, exact: true });
const clubLinks = (region) => region.locator("table tbody a[href*='/teams/']");

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

for (const season of SEASONS) {
  test(`${season}: actual RS and TS groups, rules, snapshots and labelled tables`, async ({ request, page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    const { format } = await get(request, season, "/format");
    for (const [phase, names, size, games] of [["RS", ["A", "B", "C", "D"], 6, 10], ["TS", ["E", "F"], 8, 14]]) {
      const stage = format.stages.find((entry) => entry.code === phase);
      expect(tableTiers(format, phase)).toBeNull();
      expect(tableTiers(format, phase, "group")).toEqual([{ tier: "postseason", from: 1, to: 4 }]);
      const { standings, round } = await get(request, season, `/phases/${phase}/standings`);
      if (season < 2015) expect(standings.every((row) => row.basic.qualified === false)).toBe(true);
      const groups = groupStandings(standings);
      expect(groups.map((group) => group.name)).toEqual(names);
      for (const group of groups) {
        expect(group.standings).toHaveLength(size);
        expect(group.standings.map((row) => row.basic.position)).toEqual(Array.from({ length: size }, (_, index) => index + 1));
        expect(group.standings.every((row) => row.basic.gamesPlayed === games)).toBe(true);
      }
      const { rounds } = await get(request, season, `/phases/${phase}/rounds`);
      expect(rounds).toHaveLength(games);
      expect(rounds[0].name).toBe("Round 1");
      expect(rounds.at(-1).number).toBe(round);
      for (const entry of rounds) {
        const snapshot = await get(request, season, `/phases/${phase}/standings?round=${entry.number}`);
        expect(groupStandings(snapshot.standings).map((group) => [group.name, group.standings.length])).toEqual(names.map((name) => [name, size]));
        for (const row of snapshot.standings) expect(row.basic.position).toBeLessThanOrEqual(size);
      }
      await page.goto(`/${season}/standings?phase=${phase}`);
      await expect(page.getByLabel("Group", { exact: true })).toBeVisible({ timeout: 30_000 });
      for (const name of names) {
        const region = groupRegion(page, name);
        await expect(region.getByRole("heading", { name: `Group ${name}`, exact: true })).toBeVisible();
        await expect(clubLinks(region)).toHaveCount(size);
        await expect(region.locator(".tier-row-postseason")).toHaveText(phase === "RS" ? "Top 16 places" : "Playoff places");
        await expect(region.locator('[title="Qualified"]')).toHaveCount(4);
      }
      await page.getByLabel("Group", { exact: true }).selectOption(names[1]);
      await expect(page).toHaveURL(new RegExp(`phase=${phase}&group=${names[1]}$`));
      await expect(page.getByRole("region", { name: /^Group / })).toHaveCount(1);
      const selected = groupRegion(page, names[1]);
      const expected = groups[1].standings.map((row) => row.clubCode);
      expect(await clubLinks(selected).evaluateAll((links) => links.map((link) => link.getAttribute("href").split("/").at(-1).split("-").at(-1).toUpperCase()))).toEqual(expected);
      await expect(selected.locator('[data-testid="standings-kpi-strip"]')).toContainText(expected.length === 6 ? "Top 16 cutoff" : "Playoff cutoff");
      await page.getByRole("tab", { name: "Race", exact: true }).click();
      const slider = selected.getByRole("slider", { name: "Round shown in the race" });
      await expect(slider).toHaveValue(String(games));
      await expect(clubLinks(selected)).toHaveCount(size);
      await expect(selected.locator(".badge-primary")).toHaveText(`${stage.name}: Round ${games}`);
      await slider.press("Home");
      await expect(selected.getByText(`${stage.name} start`).first()).toBeVisible();
      await slider.press("ArrowRight");
      await expect(selected.locator(".badge-primary")).toHaveText(`${stage.name}: Round 1`);
      const first = await get(request, season, `/phases/${phase}/standings?round=${rounds[0].number}`);
      for (const row of first.standings.filter((row) => row.groupName === names[1])) {
        const tableRow = selected.locator("tbody tr", { has: page.locator(`a[href^='/${season}/teams/'][href$='-${row.clubCode.toLowerCase()}']`) });
        await expect(tableRow).toContainText(`${row.basic.gamesWon}-${row.basic.gamesLost}`);
      }
      await slider.press("End");
      await expect(selected.locator(".badge-primary")).toHaveText(`${stage.name}: Round ${games}`);
    }
  });
}

test("phase/group links, invalid values, history and season switching stay canonical", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/2012/standings?phase=RS&group=A");
  await expect(groupRegion(page, "A")).toBeVisible();
  await page.getByLabel("Group", { exact: true }).selectOption("B");
  await page.reload();
  await expect(page.getByLabel("Group", { exact: true })).toHaveValue("B");
  await page.goBack();
  await expect(page.getByLabel("Group", { exact: true })).toHaveValue("A");
  await page.goForward();
  await expect(page.getByLabel("Group", { exact: true })).toHaveValue("B");
  await page.getByRole("tab", { name: "Top 16", exact: true }).click();
  await expect(page).toHaveURL(/phase=TS$/);
  await expect(page.getByLabel("Group", { exact: true })).toHaveValue("");
  await expect(groupRegion(page, "E")).toBeVisible();
  await expect(groupRegion(page, "F")).toBeVisible();
  await page.getByLabel("Group", { exact: true }).selectOption("E");
  await page.getByRole("tab", { name: "Advanced", exact: true }).click();
  await expect(page.getByLabel("Group", { exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "Table", exact: true }).click();
  await expect(page.getByLabel("Group", { exact: true })).toHaveValue("E");
  await page.getByLabel("Selected season").first().selectOption("2025");
  await expect(page).toHaveURL(/\/2025\/standings$/);
  await expect(page.getByLabel("Group", { exact: true })).toHaveCount(0);
  for (const query of ["group=invalid", "group=A&group=B"]) {
    await page.goto(`/2012/standings?phase=RS&${query}&keep=yes`);
    await expect(page).toHaveURL(/phase=RS&keep=yes$/);
    await expect(page.getByRole("region", { name: /^Group / })).toHaveCount(4);
  }
});

test("grouped races reset independently and fetch Top 16 snapshots only inside that phase", async ({ page }) => {
  const wrongRounds = [];
  page.on("request", (request) => {
    if (/\/phases\/TS\/standings\?round=(?:[1-9]|10)$/.test(request.url())) wrongRounds.push(request.url());
  });
  await page.goto("/2012/standings?phase=TS");
  await page.getByRole("tab", { name: "Race", exact: true }).click();
  const e = groupRegion(page, "E");
  const f = groupRegion(page, "F");
  await expect(e.getByRole("slider")).toHaveValue("14");
  await expect(f.getByRole("slider")).toHaveValue("14");
  await e.getByRole("slider").press("Home");
  await expect(e.getByRole("slider")).toHaveValue("0");
  await expect(f.getByRole("slider")).toHaveValue("14");
  await page.getByLabel("Group", { exact: true }).selectOption("E");
  await expect(e.getByRole("slider")).toHaveValue("14");
  expect(wrongRounds).toEqual([]);
});

test("grouped tables and races fit a 320px screen", async ({ page }) => {
  test.setTimeout(120_000);
  await mockLayoutImages(page);
  await page.addInitScript((value) => localStorage.setItem("euroleague-theme", value), "light-euroleague");
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/2012/standings?phase=RS");
  await expect(page.getByLabel("Group", { exact: true })).toBeVisible({ timeout: 30_000 });
  for (const mode of ["Table", "Race"]) {
    await page.getByRole("tab", { name: mode, exact: true }).click();
    await expect(page.locator("main .loading, main [aria-busy=\"true\"]")).toHaveCount(0, { timeout: 30_000 });
    expect(await findPageOverflow(page)).toMatchObject({ offenders: [] });
  }
});
