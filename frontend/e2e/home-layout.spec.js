import { test, expect } from "@playwright/test";
import { HEIGHT } from "./support/layout";
import { textContrast } from "./support/contrast";

test("first-place numerals contrast with the gold tint in both themes", async ({ page }) => {
  for (const route of ["/2026/home", "/2025/standings"]) {
    await page.goto(route);
    const leader = page.locator(".rank.rank-1").first();
    await expect(leader).toHaveText("1");
    // Measure the final palette, avoiding intermediate colors during a theme change.
    await page.addStyleTag({ content: "* { transition: none !important; }" });
    for (const theme of ["light-euroleague", "dark-euroleague"]) {
      await page.evaluate(name => { document.documentElement.dataset.theme = name; }, theme);
      await expect(leader).toHaveCSS("opacity", "1");
      expect(await leader.evaluate(textContrast), theme).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test("Home game and highlight labels stay readable at phone and desktop widths", async ({ page }) => {
  await page.goto("/2026/home");
  for (const width of [320, 390, 1024, 1280, 1536]) {
    await page.setViewportSize({ width, height: HEIGHT });
    for (const selector of [".match-card-head", ".result-date", ".match-card-foot", ".round-high-label"]) {
      await expect(page.locator(selector).first()).toHaveCSS("font-size", "12px");
    }
    const cards = page.locator(".match-card:visible, .result-row:visible");
    expect(await cards.evaluateAll(els => els.every(el => el.scrollWidth <= el.clientWidth))).toBe(true);
    const scores = cards.locator(".result-winner");
    await expect(scores.first()).toHaveCSS("font-size", "22px");
    const table = page.locator("#standings ol");
    await expect(table).toBeVisible();
    const gap = await page.locator("#standings").evaluate(el => el.querySelector(".panel-link").getBoundingClientRect().top - el.querySelector("ol li:last-child").getBoundingClientRect().bottom);
    expect(gap).toBeLessThan(100);
    if (width >= 1024) {
      const [scoresPanel, standingsPanel] = await page.locator("#latest-scores > section, #standings > section").evaluateAll(panels =>
        panels.map(panel => ({
          bottom: panel.getBoundingClientRect().bottom,
          footer: panel.querySelector(".panel-link").getBoundingClientRect().top,
        })),
      );
      expect(Math.abs(scoresPanel.bottom - standingsPanel.bottom)).toBeLessThan(1);
      expect(Math.abs(scoresPanel.footer - standingsPanel.footer)).toBeLessThan(1);
    }
    expect(await scores.evaluateAll(els => els.every(el => el.scrollWidth <= el.clientWidth))).toBe(true);
  }
});

test("Home tip-off times stay readable on narrow cards in both themes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/2026/home");
  const times = page.locator("#upcoming-games-list time.face-off-center");
  await expect(times.first()).toBeVisible();
  const more = page.locator('button[aria-controls="upcoming-games-list"]');
  if (await more.isVisible()) await more.click();

  for (const theme of ["light-euroleague", "dark-euroleague"]) {
    await page.evaluate(name => { document.documentElement.dataset.theme = name; }, theme);
    const foreground = await page.locator("body").evaluate(el => getComputedStyle(el).color);
    for (const time of await times.all()) {
      await expect(time).toBeVisible();
      await expect(time).toHaveCSS("opacity", "1");
      await expect(time).toHaveCSS("color", foreground);
      const size = await time.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
      expect(size).toBeGreaterThanOrEqual(12);
      expect(await time.evaluate(el => el.parentElement.scrollWidth <= el.parentElement.clientWidth)).toBe(true);
    }
  }
});

test("Upcoming games align each team under its crest with room for the tipoff", async ({ page }) => {
  await page.goto("/2026/home");
  const cards = page.locator("#upcoming-games-list .face-off:visible");
  await expect(cards.first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 640, 1024, 1400, 1440, 1920]) {
    await page.setViewportSize({ width, height: HEIGHT });
    const misaligned = await cards.evaluateAll(links => links.filter(link => {
      const midpoint = el => {
        const { left, width } = el.getBoundingClientRect();
        return left + width / 2;
      };
      const center = link.querySelector(".face-off-center").getBoundingClientRect();
      const [home, away] = [...link.querySelectorAll(".face-off-team")];
      const names = [home, away].map(team => team.querySelector("strong"));
      return [home, away].some(team => [...team.children].some(child => Math.abs(midpoint(child) - midpoint(team)) > 1)) ||
        home.firstElementChild.getBoundingClientRect().right >= center.left ||
        away.firstElementChild.getBoundingClientRect().left <= center.right ||
        names.some(name => name.offsetHeight > Math.ceil(parseFloat(getComputedStyle(name).lineHeight)));
    }).map(link => link.href));
    expect(misaligned, `width ${width}`).toEqual([]);
  }
});

test("Home shortcuts focus each section below the sticky header on phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/2026/home");
  const shortcuts = page.getByRole("navigation", { name: "Home shortcuts" });
  await expect(page.locator(".match-card").first()).toBeVisible();
  for (const [name, title] of [["Latest scores", "Latest scores"], ["Standings", "League table"]]) {
    const link = shortcuts.getByRole("link", { name });
    await link.focus();
    await link.press("Enter");
    const target = page.locator(await link.getAttribute("href"));
    await expect(target).toBeFocused();
    const header = target.locator(".panel-header");
    await expect(header.getByRole("heading", { level: 2 })).toHaveText(title);
    await expect(header).toHaveText(title);
    await expect.poll(async () => (await target.boundingBox()).y).toBeGreaterThanOrEqual(await page.locator(".app-nav").evaluate(el => el.offsetHeight));
    await expect(target).toBeInViewport();
  }
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await expect(shortcuts).toBeHidden();
});

test("Home uses the archived form heading and stays compact without portraits", async ({ page }) => {
  await page.goto("/2004/home");
  const table = page.getByRole("table", { name: "Closing stretch" });
  await expect(table.getByRole("link")).toHaveCount(4, { timeout: 30_000 });
  await expect(table.locator("[data-testid=leader-photo-placeholder]")).toHaveCount(0);
  await expect(table.getByRole("link").first()).toHaveAttribute("href", /^\/2004\/players\//);
});

test("Expanding either list focuses the first new game and collapsing restores the button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/2026/home");
  for (const id of ["upcoming-games-list", "latest-scores-list"]) {
    const button = page.locator(`button[aria-controls="${id}"]`);
    await expect(button).toBeVisible();
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await button.press("Enter");
    const sixth = page.locator(`#${id} a`).nth(5);
    await expect(sixth).toBeFocused();
    await expect(sixth).toBeInViewport();
    await button.press("Enter");
    await expect(sixth).toBeHidden();
    await expect(button).toBeFocused();
    await expect(button).toBeInViewport();
  }
});

test("Scores render before standings history and team stats retry independently", async ({ page }) => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route("**/standings/race*", async route => {
    await pending;
    await route.continue();
  });
  const stats = "**/team-stats?*";
  await page.route(stats, route => route.fulfill({ status: 503, json: {} }));
  await page.goto("/2026/home", { waitUntil: "domcontentloaded" });
  const results = page.locator("#latest-scores-list");
  try {
    await expect(results.locator(".result-row").first()).toBeVisible();
    await expect(results.locator(".result-date").first()).toBeVisible();
    await expect(results.locator(".record")).toHaveCount(0);
  } finally {
    release();
  }
  const teams = page.getByTestId("home-kpi-strip");
  await expect(teams).toContainText("5 points or fewer");
  await expect(teams.getByRole("alert")).toContainText("Could not load scoring averages", { timeout: 15000 });
  await page.unroute(stats);
  await teams.getByRole("button", { name: "Retry" }).click();
  await expect(teams.locator(".team-highlight")).toHaveCount(4);
  await expect(teams).toContainText("League avg");
});

test("Latest scores and form link to the corresponding results and player form", async ({ page }) => {
  await page.goto("/2026/home");
  await expect(page.getByRole("link", { name: "All results" })).toHaveAttribute("href", /\/2026\/games\?phase=RS&round=\d+/);
  const table = page.getByRole("table", { name: "Hot right now" });
  await expect(table.locator("tbody tr")).toHaveCount(4);
  for (const row of await table.locator("tbody tr").all()) {
    const [last, season, change] = (await row.locator("td").allTextContents()).map(Number);
    expect(change).toBeCloseTo(last - season, 1);
  }
  await page.getByRole("link", { name: "All form leaders" }).click();
  await expect(page.locator("#player-form")).toBeFocused({ timeout: 15000 });
  await expect(page.getByRole("region", { name: "Player form" })).toBeInViewport();
});

test("Round movement connects a verified win to two snapshots and respects group changes", async ({ page }) => {
  const game = {
    gameCode: 40, phaseCode: "RS", roundNumber: 4, roundName: "Round 4", played: true,
    localTeam: { clubCode: "MAD", abbreviatedName: "Madrid" },
    roadTeam: { clubCode: "VIR", abbreviatedName: "Virtus" },
    localScore: 105, roadScore: 113, scheduledAt: "2026-10-12T18:00:00Z",
  };
  let previousGroup = "Regular Season";
  await page.route("**/games?*", route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("status") !== "played") return route.fallback();
    return route.fulfill({ json: { games: [game] } });
  });
  await page.route("**/standings/race*", route => route.fulfill({ json: { rounds: [
    { round: 3, standings: [{ clubCode: "VIR", position: 11, groupName: previousGroup }] },
    { round: 4, standings: [{ clubCode: "VIR", position: 8, groupName: "Regular Season" }] },
  ] } }));
  await page.route("**/season-highs?*", route => route.fulfill({ json: { cards: [
    { metric: "pir", record: { gameCode: 40, playerName: "Smith, John", clubCode: "VIR", value: 36 } },
  ] } }));
  await page.goto("/2026/home");
  const review = page.getByRole("group", { name: "Round in review" });
  await expect(review).toContainText("Virtus climbed from 11th to 8th");
  await expect(review.getByRole("link", { name: /113-105 win/ })).toHaveAttribute("href", /-40$/);
  previousGroup = "Group A";
  await page.reload();
  await expect(review.getByTestId("round-standout")).toContainText("John Smith");
  await expect(review).not.toContainText("climbed");
});
