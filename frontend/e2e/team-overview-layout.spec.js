import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug, mockLayoutImages } from "./support/layout";

test.beforeEach(async ({ page }) => { await mockLayoutImages(page); });

// The team page's Overview tab. The games are mocked (known TV codes and names, a next game); the team,
// standings and league numbers are the live ones.
const API = "http://localhost:3000/api/seasons";
const crest = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>";

async function liveTeam(page) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  const { teams } = await (await page.request.get(`${API}/${code}/teams`)).json();
  // The club with the longest name, to stretch the header, and another club for it to play.
  const byLength = [...teams].sort((a, b) => (b.name ?? "").length - (a.name ?? "").length);
  const [team, rival] = byLength;
  return { slug, team, rival };
}

// Three played games and three to come, the club at home in the first of each kind.
function gamesFor(team, opponent, { upcoming = 3, played = 3 } = {}) {
  opponent = { ...opponent, tvCode: opponent.tvCode ?? opponent.abbreviatedName };
  const club = { clubCode: team.clubCode, name: team.name, abbreviatedName: team.abbreviatedName, tvCode: team.tvCode ?? team.abbreviatedName, crestUrl: crest };
  const row = (index, isPlayed) => {
    const home = index % 2 === 0;
    return {
      gameCode: 9000 + index,
      played: isPlayed,
      phaseCode: "RS",
      phaseName: "Regular Season",
      roundNumber: index + 1,
      scheduledAt: new Date(Date.UTC(2026, isPlayed ? 0 : 11, 10 + index, 18, 30)).toISOString(),
      localTeam: home ? club : opponent,
      roadTeam: home ? opponent : club,
      localScore: isPlayed ? (home ? 90 : 70) : null,
      roadScore: isPlayed ? (home ? 70 : 90) : null,
    };
  };
  const games = [...Array.from({ length: played }, (_, i) => row(i, true)), ...Array.from({ length: upcoming }, (_, i) => row(played + i, false))];
  return { games, pagination: { hasMore: false } };
}

async function mockGames(page, payload) {
  await page.route((url) => /\/api\/seasons\/[^/]+\/teams\/[^/]+\/games$/.test(url.pathname), (route) => route.fulfill({ json: payload }));
}

test("in the quick comparison only the other club's label opens its team page", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  await mockGames(page, gamesFor(team, rival));
  await page.goto(`/${slug}/teams/${team.clubCode}`);
  const compare = page.locator("section", { has: page.getByRole("heading", { name: "Quick comparison" }) });
  await expect(compare.locator("img").first()).toBeVisible({ timeout: 30_000 });
  const panel = compare.locator("#team-compare-panel");
  const links = panel.getByRole("link");
  await expect(links).toHaveCount(1);
  await expect(links.first()).toHaveAttribute("href", new RegExp(`/${slug}/teams/(?!${team.clubCode}$)[^/]+$`));
});

// F-19: a missing value never wins a comparison row; two valid values (a zero among them) still do.
test("in the quick comparison a missing value shows as unavailable without a winner, and a valid zero can win", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  await mockGames(page, gamesFor(team, rival));
  await page.route((url) => /\/api\/seasons\/[^/]+\/advanced\/standings$/.test(url.pathname), async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    for (const row of json.standings ?? []) {
      if (row.clubCode !== team.clubCode) continue;
      row.defensiveRating = null;
      row.tovPct = 0;
    }
    await route.fulfill({ response, json });
  });
  await page.goto(`/${slug}/teams/${team.clubCode}`);
  const panel = page.locator("section", { has: page.getByRole("heading", { name: "Quick comparison" }) }).locator("#team-compare-panel");
  // A comparison row is the three-column grid: the club's value, the label, the other club's value.
  const row = (label) => panel.locator("div[class*='grid-cols-[1fr_9rem_1fr]']").filter({ has: page.getByText(new RegExp(`^${label}`)) });
  const defensive = row("Defensive rating");
  await expect(defensive).toHaveCount(1, { timeout: 30_000 });
  await expect(defensive.locator(".tabular-nums").first()).toHaveText("—");
  await expect(defensive.locator(".tabular-nums").last()).toHaveText(/^\d+\.\d$/);
  await expect(defensive.locator(".bg-primary\\/10")).toHaveCount(0);
  // The club's turnover rate of 0 beats the other club's (lower is better), so its side is highlighted.
  const turnovers = row("Turnover %");
  await expect(turnovers.locator(".bg-primary\\/10")).toHaveCount(1);
  await expect(turnovers.locator(".tabular-nums").first()).toHaveClass(/comparison-highlight/);
  await expect(turnovers.locator(".comparison-highlight")).toHaveText("0.0%");
});

test("two-digit fixture rounds, dates and three-digit results stay legible", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  const payload = gamesFor(team, rival, { played: 19, upcoming: 8 });
  Object.assign(payload.games[18], { localScore: 101, roadScore: 100 });
  await mockGames(page, payload);
  await page.goto(`/${slug}/teams/${team.clubCode}`);
  for (const width of [1440, 1280, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: HEIGHT });
    const rows = page.locator(".profile-fixture:visible");
    await expect(rows).toHaveCount(width >= 1280 ? 16 : 10);
    await expect(rows.first()).toHaveAccessibleName(/Round 19/);
    await expect(rows.first().locator(".fixture-round [aria-hidden]")).toHaveText("R19");
    await expect(rows.first().locator(".fixture-result")).toHaveText("101-100");
    await expect(rows.locator("time").first()).toHaveAttribute("datetime", payload.games[19].scheduledAt);
    await page.evaluate(() => document.fonts.ready);
    expect(await rows.evaluateAll(links => links.every(link =>
      link.scrollWidth <= link.clientWidth + 1 && [...link.querySelectorAll(".fixture-round,.fixture-result")]
        .every(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().height < 30)
    ))).toBe(true);
  }
});

test("failed stages never replace the schedule with zeros, and a retry keeps the selected tab", async ({ page }) => {
  await page.route("**/seasons/2026/phases", route => route.fulfill({ status: 503, json: {} }));
  await page.goto("/2026/teams/PAR?tab=games");
  const panel = page.locator("#team-panel");
  await expect(panel.getByText("Could not load competition stages.")).toBeVisible();
  await expect(panel).not.toContainText("No games");
  await page.getByRole("tab", { name: "Shooting", exact: true }).click();
  await expect(panel).not.toContainText("undefined");
  await page.getByRole("tab", { name: "Games", exact: true }).click();
  await page.unroute("**/seasons/2026/phases");
  await panel.getByRole("button", { name: "Retry" }).click();
  await expect(panel.getByRole("button", { name: /^All [1-9]/ })).toBeVisible();
});

test("a failed scoring summary has a local retry", async ({ page }) => {
  const url = "**/teams/PAR/team-stats*";
  await page.route(url, route => route.fulfill({ status: 503, json: {} }));
  await page.goto("/2026/teams/PAR");
  const record = page.getByLabel("Phase snapshot");
  await expect(record.getByText("Could not load scoring averages.")).toBeVisible();
  await page.unroute(url);
  await record.getByRole("button", { name: "Retry" }).click();
  await expect(record.getByText("Scored")).toBeVisible();
});

test("a completed Final Four shows the club record without a fabricated league rank", async ({ page }) => {
  await page.goto("/2025/teams/OLY?phase=FF");
  const record = page.getByLabel("Phase snapshot");
  await expect(record.getByText("2-0", { exact: true })).toBeVisible();
  await expect(record).not.toContainText("Standing");
  await expect(page.getByRole("heading", { name: /ranks in the postseason/i })).toBeVisible();
  await expect(page.getByText("All stages").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Quick comparison" })).toHaveCount(0);
});

test("a walkover counts, cancelled fixtures do not, and an incomplete result cannot supply a record", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  const payload = gamesFor(team, rival, { played: 2, upcoming: 1 });
  Object.assign(payload.games[0], { gameStatus: "Walkover", localScore: 20, roadScore: 0 });
  payload.games[2].status = "cancelled";
  await mockGames(page, payload);
  await page.route("**/phases/RS/standings*", route => route.fulfill({ json: { standings: [] } }));
  await page.goto(`/${slug}/teams/${team.clubCode}`);
  await expect(page.getByLabel("Phase snapshot").getByText("2-0", { exact: true })).toBeVisible();
  payload.games[1].localScore = null;
  await page.reload();
  await expect(page.getByText(/Record unavailable for the Regular Season/i)).toBeVisible();
});

test("Overview shows each qualified leader once, keeps ties and ignores missing values", async ({ page }) => {
  const player = (personKey, pointsScored, totalRebounds, qualified = true) => ({
    personKey, playerName: personKey, clubCode: "PAR", qualified,
    traditional: { pointsScored, totalRebounds, assists: null, pir: pointsScored, gamesPlayed: "12.0" },
  });
  await page.route("**/season-stats?*", route => route.fulfill({ json: {
    players: [player("FIRST", 17, null), player("SECOND", 17, 5), player("OTHER", 10, 2), player("SHORT", 30, 9, false)],
    pagination: { hasMore: false },
  } }));
  await page.goto("/2026/teams/PAR");
  const leaders = page.getByRole("group", { name: "Team leaders" });
  const links = leaders.getByRole("link");
  await expect(links).toHaveCount(2);
  await expect(links.first()).toHaveAttribute("href", /SECOND/i);
  await expect(links.first()).toContainText("12 games");
  await expect(links.last()).toHaveAttribute("href", /FIRST/i);
  await expect(links.first().getByText(/^1st/)).toHaveCount(3);
  await expect(links.last().getByText(/^1st/)).toHaveCount(2);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: HEIGHT });
    expect(await leaders.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await page.getByRole("button", { name: "Roster", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Roster", exact: true })).toHaveAttribute("aria-selected", "true");
});

test("visiting Games keeps dates and times separate on the team page", async ({ page }) => {
  const { slug, team, rival } = await liveTeam(page);
  await mockGames(page, gamesFor(team, rival));
  await page.goto(`/${slug}/teams/${team.clubCode}`);
  const time = page.locator('[data-fixture-place="team-upcoming"] time').first();
  await expect(time).toBeVisible();
  const typography = () => time.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.display, style.fontSize, style.fontFamily, style.columnGap];
  });
  const before = await typography();
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Games", exact: true }).click();
  await expect(page.locator(".fixture-card").first()).toBeVisible();
  await page.goBack();
  await expect(time).toBeVisible();
  expect(await typography()).toEqual(before);
});
