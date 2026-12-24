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
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: HEIGHT });
    for (const selector of [".match-card-head", ".game-team .record", ".match-card-foot", ".status-chip.final", ".home-chips .label"]) {
      await expect(page.locator(selector).first()).toHaveCSS("font-size", "12px");
    }
    const cards = page.locator(".match-card:visible");
    expect(await cards.evaluateAll(els => els.every(el => el.scrollWidth <= el.clientWidth))).toBe(true);
    const names = cards.locator(".game-team > span.flex-1");
    await expect(names.first()).toBeVisible();
    expect(await names.evaluateAll(els => els.every(el => el.scrollWidth <= el.clientWidth))).toBe(true);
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

// An older season has no player photos: a leaders card shows a silhouette in the photo's place, so it keeps its shape.
test("2004: a leaders card without a photo shows a silhouette in its place", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto("/2004/home");
  const row = page.getByRole("group", { name: "Hot right now" }).first();
  await expect(row.getByRole("link")).toHaveCount(4, { timeout: 30_000 });
  // Every card has a photo or the silhouette, never neither.
  await expect(row.locator("img.kpi-chip-image, [data-testid=leader-photo-placeholder]")).toHaveCount(4);
  await expect(row.locator("[data-testid=leader-photo-placeholder]").first()).toBeVisible();
});
