import { test, expect } from "@playwright/test";
import { HEIGHT, findPageOverflow, seasonSlug, mockLayoutImages } from "./support/layout";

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
  await expect(turnovers.locator(".bg-primary\\/10")).toHaveClass(/text-right/);
});

// Holds every API answer but the season catalog and format, so the loading skeletons stay on screen.
const isSeasonShape = (pathname) => pathname === "/api/seasons" || /\/(format|phases|status)$/.test(pathname);

test("the team page loading skeleton fits a 320px phone", async ({ page }) => {
  const { slug, team } = await liveTeam(page);
  await page.setViewportSize({ width: 320, height: HEIGHT });
  await page.route("http://localhost:3000/api/**", (route) => {
    if (isSeasonShape(new URL(route.request().url()).pathname)) return route.continue();
  });
  await page.goto(`/${slug}/teams/${team.clubCode}`);
  await expect(page.locator(".skeleton:visible").first()).toBeVisible({ timeout: 30_000 });
  expect(await findPageOverflow(page)).toMatchObject({ offenders: [] });
});
