import { test, expect } from "@playwright/test";

const api = "http://localhost:3000/api";
const now = Date.parse("2026-12-03T19:00:00+01:00");
const card = (page, code) => page.locator(`[data-fixture-code="${code}"]`);

test.use({ timezoneId: "Europe/Belgrade" });
test.beforeEach(async ({ page, request }) => {
  expect((await (await request.get(api + "/health")).json()).target).toBe("local");
  await page.clock.setFixedTime(new Date(now));
  await page.addInitScript(at => {
    localStorage.setItem("analytics-consent", JSON.stringify({ choice: "rejected", at }));
    window.feeds = [];
    window.EventSource = class extends EventTarget {
      constructor(url) {
        super();
        this.url = url;
        window.feeds.push(this);
      }
      close() { this.closed = true; }
    };
  }, new Date(now).toISOString());
});

async function fixtures(page, count = 6) {
  const { seasonCode } = await (await page.request.get(api + "/seasons/default")).json();
  const year = seasonCode.slice(-4);
  const { games } = await (await page.request.get(api + `/seasons/${year}/games?status=scheduled&order=asc&limit=10`)).json();
  const rows = Array.from({ length: count }, (_, i) => ({
    ...games[i % games.length], gameCode: i + 1, phaseCode: "RS", roundNumber: 13, roundName: "Round 13",
    played: false, status: "scheduled", scheduledAt: new Date(now - 60 * 60_000 + i * 1000).toISOString(),
  }));
  const calls = [];
  const scores = rows.map(row => ({
    key: `E${year}:${row.gameCode}`, phase: "in-progress", score: [85, 82], period: "OT1", clock: "02:18",
    opensAt: now - 3600_000, scheduled: false, done: false, delayed: false,
    revision: 1, validAt: new Date(now).toISOString(),
  }));
  await page.route("**/api/live**", route => {
    const url = new URL(route.request().url());
    const keys = url.searchParams.get("games")?.split(",").map(Number);
    calls.push(keys ?? url.pathname);
    if (!keys) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { games: keys.map(code => scores[code - 1]) } });
  });
  await page.route(`**/api/seasons/${year}/games?*`, route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("status") !== "scheduled" && !params.has("round")) return route.fallback();
    const selected = params.has("round") ? rows.filter(r => r.roundNumber === Number(params.get("round"))) : rows;
    return route.fulfill({ json: { games: selected, pagination: { total: selected.length, hasMore: false } } });
  });
  return { year, rows, calls, scores };
}

test("Home only requests visible cards and renders score corrections and delays", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 940 });
  const { year, calls, scores } = await fixtures(page);
  await page.goto(`/${year}/home`);
  const list = page.locator("#upcoming-games-list");
  await list.scrollIntoViewIfNeeded();
  await expect(card(page, 1)).toContainText("Live · OT1 · 02:18");
  await expect(card(page, 1).locator(".score")).toHaveText(["85", "82"]);
  await expect(card(page, 6)).toBeHidden();
  expect(calls.flat()).not.toContain(6);
  scores[0].score = [83, 82];
  await page.locator('[aria-controls="upcoming-games-list"]').click();
  await card(page, 6).scrollIntoViewIfNeeded();
  await expect(card(page, 6)).toContainText("02:18");
  await card(page, 1).scrollIntoViewIfNeeded();
  await expect(card(page, 1).locator(".score")).toHaveText(["83", "82"]);
  scores[0].delayed = true;
  await page.locator('[aria-controls="upcoming-games-list"]').click();
  await card(page, 1).scrollIntoViewIfNeeded();
  await expect(card(page, 1)).toContainText("Updates delayed");
  await expect(card(page, 1).locator(".score")).toHaveText(["83", "82"]);
  expect(calls.every(Array.isArray)).toBe(true);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

test("Games selects only visible eligible fixtures in the chosen round", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 1100 });
  const { year, rows, calls, scores } = await fixtures(page);
  rows[1].status = "postponed";
  rows[2].status = "cancelled";
  rows[3].scheduledAt = null;
  Object.assign(rows[4], { played: true, status: "completed", localScore: 100, roadScore: 95, overtimes: 1 });
  rows[5].roundNumber = 14;
  scores[0].score = [0, 0];
  await page.goto(`/${year}/games?phase=RS&round=13`);
  await expect(card(page, 1)).toContainText("Live · OT1 · 02:18");
  await expect(card(page, 1)).toHaveCSS("opacity", "1");
  await expect(card(page, 1).locator(".score-pill")).toHaveAttribute("aria-label", "Score 0 to 0");
  await expect(card(page, 1).locator(".win")).toHaveCount(0);
  await expect(card(page, 2)).toContainText("Postponed");
  await expect(card(page, 3)).toContainText("Cancelled");
  await expect(card(page, 5)).toContainText("Final · OT");
  expect(calls).toEqual([[1]]);
  await page.getByRole("tab", { name: /^(Round )?14$/ }).click();
  await expect(card(page, 6)).toContainText("Live · OT1");
  expect(calls.at(-1)).toEqual([6]);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
  Object.assign(rows[0], { played: true, status: "completed", localScore: 88, roadScore: 84 });
  await page.goto(`/${year}/games?phase=RS&round=13`);
  await expect(card(page, 1).locator(".score-pill")).toHaveAttribute("aria-label", "Final score 88 to 84");
  await expect(card(page, 1)).not.toContainText("Preview");
  expect(calls).toEqual([[1], [6]]);
});

for (const source of ["Home", "Games"]) {
  test(`${source} opens a native game and restores the originating card and filters`, async ({ page }) => {
    const home = source === "Home";
    await page.setViewportSize({ width: home ? 390 : 1024, height: 740 });
    const { year, rows } = await fixtures(page);
    const code = home ? 6 : 2;
    const path = `/${year}/${home ? "home" : "games?phase=RS&round=13"}`;
    await page.route(`**/api/seasons/${year}/games/${code}`, route => route.fulfill({ json: { game: rows[code - 1] } }));
    await page.goto(path);
    if (home) await page.locator('[aria-controls="upcoming-games-list"]').click();
    const link = card(page, code);
    await link.scrollIntoViewIfNeeded();
    await expect(link).toContainText("02:18");
    const before = await page.evaluate(() => window.scrollY);
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/games/[^/]*${code}[?]native=1$`));
    await expect.poll(() => page.evaluate(() => window.feeds.filter(f => !f.closed).length)).toBe(1);
    await page.getByRole("tab", { name: "Overview", exact: true }).click();
    const back = page.getByRole("link", { name: `Back to ${source}`, exact: true }).first();
    await expect(back).toHaveAttribute("href", path);
    await back.click();
    await expect(page).toHaveURL(path);
    await expect(link).toBeVisible();
    await expect(link).toBeFocused();
    await expect.poll(() => page.evaluate(y => Math.abs(window.scrollY - y), before)).toBeLessThan(5);
    expect(await page.evaluate(() => window.feeds.filter(f => !f.closed).length)).toBe(0);
  });
}

test("Games returns from a published detail to the cached round without requesting that score again", async ({ page }) => {
  const { year, rows, calls } = await fixtures(page, 1);
  const path = `/${year}/games?phase=RS&round=13`;
  const game = { ...rows[0], played: true, status: "completed", localScore: 84, roadScore: 82 };
  await page.route(`**/api/seasons/${year}/games/1`, route => route.fulfill({ json: { game } }));
  await page.goto(path);
  await expect(card(page, 1)).toContainText("Live · OT1");
  await card(page, 1).click();
  await expect(page.getByRole("tablist", { name: "Game detail" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Games", exact: true }).first().click();
  await expect(card(page, 1).locator(".score-pill")).toHaveAttribute("aria-label", "Final score 84 to 82");
  await expect(card(page, 1)).toBeFocused();
  expect(calls).toEqual([[1]]);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

for (const width of [390, 1024]) {
  test(`passive Live navigation and round count at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1200 });
    const { year, calls, scores } = await fixtures(page, 4);
    scores[1].delayed = true;
    Object.assign(scores[2], { phase: "final", done: true });
    await page.goto(`/${year}/home`);
    await page.locator("#upcoming-games-list").scrollIntoViewIfNeeded();
    const line = page.locator("main h1 + p");
    await expect(line).toContainText("2 games confirmed live");
    await expect(line.getByRole("link")).toHaveAttribute("href", `/${year}/live?native=1`);
    const before = calls.length;
    if (width < 640) await page.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(page.getByRole("link", { name: /Live.*Games in progress/ })).toBeVisible();
    expect(calls).toHaveLength(before);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(line).not.toContainText("confirmed live");
    await expect(page.getByTitle("Games in progress")).toHaveCount(0);
    expect(calls).toHaveLength(before);
    scores[3].done = true;
    scores[3].phase = "final";
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(line).toContainText("1 game confirmed live");
  });
}

test("unrelated and historical routes never start collection", async ({ page }) => {
  const { year, calls } = await fixtures(page);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto(`/${year}/standings`);
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(page.getByRole("link", { name: "Live", exact: true })).toBeVisible();
  await page.goto(`/${year - 1}/games`);
  await expect(page.locator(".fixture-card").first()).toBeVisible();
  await expect(page.locator('.fixture-card[href*="native=1"]')).toHaveCount(0);
  expect(calls).toEqual([]);
  expect(await page.evaluate(() => window.feeds.length)).toBe(0);
});

for (const theme of ["light-euroleague", "dark-euroleague"]) {
  test(`fixture score layouts in ${theme}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(value => localStorage.setItem("euroleague-theme", value), theme);
    const { year, rows, scores } = await fixtures(page, 3);
    Object.assign(rows[0].localTeam, { name: "Anadolu Efes Istanbul", abbreviatedName: "Anadolu Efes Istanbul" });
    Object.assign(rows[0].roadTeam, { name: "Partizan Mozzart Bet Belgrade", abbreviatedName: "Partizan Mozzart Bet Belgrade" });
    scores[0].score = [108, 110];
    scores[1].delayed = true;
    scores[2].phase = "finalizing";
    for (const route of ["home", "games?phase=RS&round=13"]) {
      await page.goto(`/${year}/${route}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const first = card(page, 1);
      await first.scrollIntoViewIfNeeded();
      await expect(first).toContainText("02:18");
      await page.evaluate(() => document.fonts.ready);
      await expect(first).toHaveCSS("opacity", "1");
      if (route !== "home") await expect(first.locator(".fixture-center")).toHaveCSS("opacity", "1");
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 960 });
        await first.scrollIntoViewIfNeeded();
        await expect.poll(() => page.evaluate(() =>
          [document.documentElement, ...document.querySelectorAll("[data-fixture-code]")].some(el => el.scrollWidth > el.clientWidth + 1),
        )).toBeFalsy();
        await first.screenshot({ path: info.outputPath(`${route.split("?")[0]}-${width}.png`) });
      }
    }
  });
}
