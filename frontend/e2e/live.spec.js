import { test, expect } from "@playwright/test";
import { seasonSlug } from "./support/layout";

// The Live tab: shown for the current season only, it hands the tab to the separate live-games app while one of today's games
// is still to finish, and shows the upcoming games otherwise. The clock and time zone are fixed and the scheduled games are
// answered from here, so every state can be reached whatever the real calendar. The live app itself is never called: its address
// and its wake check are answered from here.
const API = "http://localhost:3000/api";

test.use({ timezoneId: "Europe/Belgrade", viewport: { width: 1024, height: 800 } });

// Real scheduled games supply the fields the cards need; each case gives them its own start times, results and status.
async function realGames(page, slug) {
  const { games } = await (await page.request.get(`${API}/seasons/${slug}/games?status=scheduled&order=asc&limit=3`)).json();
  return games;
}

function serveScheduled(page, games) {
  return page.route(/\/api\/seasons\/[^/]+\/games\?/, (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("status") !== "scheduled") return route.fallback();
    return route.fulfill({ json: { games, pagination: { limit: 10, offset: 0, total: games.length, hasMore: false } } });
  });
}

// The live app's address answers a stub page, and its wake check (`/api/live/status`) says "not ready" until `wake` is called,
// as while the free Render service starts. With `hold` the wake checks get no answer until `release` answers them.
async function stubLiveApp(page, { hold = false } = {}) {
  const { url } = await (await page.request.get(`${API}/live`)).json();
  let ready = false;
  const statusChecks = [];
  const held = [];
  await page.route(/\/api\/live\/status$/, (route) => {
    statusChecks.push(ready);
    if (hold) {
      held.push(route);
      return undefined;
    }
    return route.fulfill({ json: { ready } });
  });
  await page.route((address) => address.href.startsWith(url), (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Live stub</title><h1>Live stub</h1>" }),
  );
  return {
    url,
    statusChecks,
    wake: () => {
      ready = true;
    },
    release: (answer) => Promise.all(held.splice(0).map((route) => route.fulfill({ json: { ready: answer } }))),
  };
}

// A game at 20:00 on 3 December 2026, seen at 14:00 that day: still to finish. `install` hands the page's timers to the test clock.
async function openOnGameDay(page, { install = false } = {}) {
  const slug = await seasonSlug(page);
  const games = await realGames(page, slug);
  const now = new Date("2026-12-03T14:00:00+01:00");
  if (install) await page.clock.install({ time: now });
  else await page.clock.setFixedTime(now);
  await serveScheduled(page, [{ ...games[0], scheduledAt: "2026-12-03T20:00:00+01:00", played: false, status: "scheduled" }]);
  const live = await stubLiveApp(page);
  return { slug, live };
}

const sections = (page) => page.getByRole("navigation", { name: "Sections" });
const upcomingHeading = (page) => page.getByRole("heading", { name: "Upcoming games" });
const opening = (page) => page.getByRole("status").filter({ hasText: "Opening live games…" });
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test.beforeEach(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

test("the Live tab is second for the current season and absent for an older one", async ({ page }) => {
  const slug = await seasonSlug(page);
  await expect(sections(page).getByRole("link")).toHaveText([
    "Home", "Live", "Overview", "Standings", "Games", "Teams", "Players", "Leaders", "Records", "Compare", "Postseason",
  ]);

  await page.goto(`/${Number(slug) - 1}/home`);
  await expect(sections(page).getByRole("link")).toHaveCount(10);
  await expect(sections(page).getByRole("link", { name: "Live", exact: true })).toHaveCount(0);
});

test("an older season's Live address goes to the current season's", async ({ page }) => {
  const slug = await seasonSlug(page);
  await page.goto(`/${Number(slug) - 1}/live`);
  await expect(page).toHaveURL(new RegExp(`/${slug}/live$`));
});

test("on a game day the page waits on its own message while the live app wakes, then replaces itself with it, and Back returns", async ({ page }) => {
  const { slug, live } = await openOnGameDay(page);

  await page.goto(`/${slug}/home`);
  await sections(page).getByRole("link", { name: "Live", exact: true }).click();
  await expect(opening(page)).toBeVisible();
  await expect(opening(page)).toContainText("The live scores service is starting up. This can take up to a minute.");
  // Still here after a few "not ready" answers: Render's waiting page is never shown.
  await expect.poll(() => live.statusChecks.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  await expect(page).toHaveURL(new RegExp(`/${slug}/live$`));
  await expect(page.getByRole("link", { name: "Go to live games anyway" })).toHaveCount(0);

  live.wake();
  await expect(page.getByRole("heading", { name: "Live stub" })).toBeVisible();
  expect(page.url().startsWith(live.url)).toBe(true);

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/${slug}/home$`));
});

for (const [theme, param] of [["light-euroleague", "light"], ["dark-euroleague", "dark"]]) {
  test(`the live app is opened with this site's ${param} theme`, async ({ page }) => {
    await page.addInitScript((value) => window.localStorage.setItem("euroleague-theme", value), theme);
    const { slug, live } = await openOnGameDay(page);
    live.wake();
    await page.goto(`/${slug}/live`);
    await expect(page.getByRole("heading", { name: "Live stub" })).toBeVisible();
    expect(new URL(page.url()).searchParams.get("theme")).toBe(param);
  });
}

test("after 90 seconds without the live app it says so and offers a way through", async ({ page }) => {
  const { slug, live } = await openOnGameDay(page, { install: true });
  await page.goto(`/${slug}/live`);
  await expect(opening(page)).toBeVisible();
  await expect(page.getByText("This is taking longer than usual.")).toHaveCount(0);

  await page.clock.runFor(91_000);
  await expect(page.getByText("This is taking longer than usual.")).toBeVisible();
  const anyway = page.getByRole("link", { name: "Go to live games anyway" });
  await expect(anyway).toHaveAttribute("href", new RegExp(`^${escapeRegExp(live.url)}\\?theme=(light|dark)$`));
  await anyway.click();
  await expect(page.getByRole("heading", { name: "Live stub" })).toBeVisible();
});

test("an open page enters the game day at the viewer's midnight without a reload", async ({ page }) => {
  const slug = await seasonSlug(page);
  const games = await realGames(page, slug);
  await page.clock.install({ time: new Date("2026-12-02T23:59:00+01:00") });
  await serveScheduled(page, [{ ...games[0], scheduledAt: "2026-12-03T20:00:00+01:00", played: false, status: "scheduled" }]);
  const live = await stubLiveApp(page);

  await page.goto(`/${slug}/live`);
  await expect(page.getByText("No games today. Live scores open here on game days.")).toBeVisible();
  expect(live.statusChecks).toHaveLength(0);

  await page.clock.runFor(90_000);
  await expect(opening(page)).toBeVisible();
  await expect.poll(() => live.statusChecks.length).toBeGreaterThanOrEqual(1);
  await expect(page).toHaveURL(new RegExp(`/${slug}/live$`));
});

test("when the last game's window ends while the wake check is pending, the page goes back to the schedule and a late ready is ignored", async ({ page }) => {
  const slug = await seasonSlug(page);
  const games = await realGames(page, slug);
  // Tip-off at 20:00, so the game counts until 22:30.
  await page.clock.install({ time: new Date("2026-12-03T22:29:00+01:00") });
  await serveScheduled(page, [{ ...games[0], scheduledAt: "2026-12-03T20:00:00+01:00", played: false, status: "scheduled" }]);
  const live = await stubLiveApp(page, { hold: true });

  await page.goto(`/${slug}/live`);
  await expect(opening(page)).toBeVisible();
  await expect.poll(() => live.statusChecks.length).toBe(1);

  await page.clock.runFor(90_000);
  await expect(page.getByText("No games today. Live scores open here on game days.")).toBeVisible();

  await live.release(true);
  await page.clock.runFor(10_000);
  await expect(page).toHaveURL(new RegExp(`/${slug}/live$`));
  await expect(page.getByText("No games today. Live scores open here on game days.")).toBeVisible();
  // No more wake checks once the window is over.
  expect(live.statusChecks).toHaveLength(1);
});

test("a ready reply that lands after the cutoff but before the page's next clock tick does not redirect", async ({ page }) => {
  const slug = await seasonSlug(page);
  const games = await realGames(page, slug);
  // Tip-off at 20:00, so the game counts until 22:30; the page's clock ticks every 30 seconds from 22:29:50.
  await page.clock.install({ time: new Date("2026-12-03T22:29:50+01:00") });
  await serveScheduled(page, [{ ...games[0], scheduledAt: "2026-12-03T20:00:00+01:00", played: false, status: "scheduled" }]);
  const live = await stubLiveApp(page, { hold: true });

  await page.goto(`/${slug}/live`);
  await expect(opening(page)).toBeVisible();
  await expect.poll(() => live.statusChecks.length).toBe(1);

  // 22:30:02: past the cutoff, before the tick at 22:30:20, so the page still shows the waiting message.
  await page.clock.runFor(12_000);
  await expect(opening(page)).toBeVisible();
  await live.release(true);
  await expect(page.getByText("No games today. Live scores open here on game days.")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/${slug}/live$`));
});

test("a game long past its tip-off without a result, or postponed, does not count as still to finish", async ({ page }) => {
  const slug = await seasonSlug(page);
  const games = await realGames(page, slug);
  await page.clock.setFixedTime(new Date("2026-12-03T22:00:00+01:00"));
  await serveScheduled(page, [
    { ...games[0], scheduledAt: "2026-12-03T18:30:00+01:00", played: false, status: "awaiting_result" },
    { ...games[1], scheduledAt: "2026-12-03T21:30:00+01:00", played: false, status: "postponed" },
    { ...games[2], scheduledAt: "2026-12-05T19:00:00+01:00", played: false, status: "scheduled" },
  ]);
  await stubLiveApp(page);

  await page.goto(`/${slug}/live`);
  await expect(page.getByText("No games today. Live scores open here on game days.")).toBeVisible();
  await expect(upcomingHeading(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/${slug}/live$`));
});

test("on a day without games the tab shows the upcoming games", async ({ page }) => {
  const slug = await seasonSlug(page);
  const games = await realGames(page, slug);
  await page.clock.setFixedTime(new Date("2026-12-01T12:00:00+01:00"));
  await serveScheduled(page, games.map((game, index) => ({ ...game, scheduledAt: `2026-12-0${3 + index}T19:00:00+01:00`, played: false })));
  await stubLiveApp(page);

  await page.goto(`/${slug}/live`);
  await expect(page.locator("main h1")).toHaveText("Live");
  await expect(upcomingHeading(page)).toBeVisible();
  await expect(page.locator(".match-card")).toHaveCount(games.length);
  await expect(page).toHaveTitle("Live | JMP EuroLeague");
});
