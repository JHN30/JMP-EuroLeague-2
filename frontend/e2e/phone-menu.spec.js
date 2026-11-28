import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

// The phone menu (below 640px): its list, its animation, its footer, and the logo link to Home.
const SECTIONS = ["Home", "Live", "Overview", "Standings", "Games", "Teams", "Players", "Leaders", "Records", "Compare", "Postseason"];

const menuButton = (page) => page.getByRole("button", { name: "Menu" });
const panel = (page) => page.locator("#site-menu");
const logo = (page) => page.locator("header a[aria-label='Home']");
const expectNoSidewaysScroll = (page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

// The panel's opacity on every animation frame for 700ms from when it appears, to see it fade in. The window starts with the
// panel, not the click, so a slow click under load cannot use it up before the fade ends.
async function opacityWhileOpening(page) {
  await page.evaluate(() => {
    window.__samples = [];
    window.__sampling = true;
    let start = null;
    const tick = () => {
      const el = document.getElementById("site-menu");
      if (el) {
        start ??= performance.now();
        window.__samples.push(Number(getComputedStyle(el).opacity));
      }
      if (start === null || performance.now() - start < 700) requestAnimationFrame(tick);
      else window.__sampling = false;
    };
    requestAnimationFrame(tick);
  });
  await menuButton(page).click();
  await page.waitForFunction(() => window.__sampling === false);
  return page.evaluate(() => window.__samples);
}

for (const width of [320, 390, 639]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: HEIGHT } });

    test("the menu is a single column of icon rows that fades and slides in, with a labelled footer", async ({ page }) => {
      await seasonSlug(page);
      const samples = await opacityWhileOpening(page);
      // It faded in: some frame was part-way, and it ended fully visible.
      expect(Math.min(...samples)).toBeLessThan(1);
      expect(samples.at(-1)).toBe(1);

      // Settled right under the 48px bar (its own border takes the last pixel).
      await expect.poll(() => panel(page).evaluate((el) => Math.round(el.getBoundingClientRect().top))).toBeGreaterThanOrEqual(47);
      expect(await panel(page).evaluate((el) => Math.round(el.getBoundingClientRect().top))).toBeLessThanOrEqual(48);
      const links = page.getByRole("navigation", { name: "Sections" }).getByRole("link");
      await expect(links).toHaveText(SECTIONS);

      // One column: every row has the same left edge and width, 44px or taller, reading top to bottom with a line between rows, and
      // each carries an icon that the link's name does not include; all settled in place.
      const geometry = await links.evaluateAll((els) =>
        els.map((el) => {
          const rect = el.getBoundingClientRect();
          return { left: Math.round(rect.left), width: Math.round(rect.width), top: Math.round(rect.top), height: Math.round(rect.height), icon: Boolean(el.querySelector("svg[aria-hidden=true]")), opacity: getComputedStyle(el.parentElement).opacity };
        }),
      );
      expect(new Set(geometry.map((row) => row.left)).size).toBe(1);
      expect(new Set(geometry.map((row) => row.width)).size).toBe(1);
      expect(geometry.every((row) => row.opacity === "1" && row.icon && row.height >= 44)).toBe(true);
      for (let i = 1; i < geometry.length; i++) expect(geometry[i].top).toBeGreaterThan(geometry[i - 1].top);
      const dividers = await links.evaluateAll((els) => els.map((el) => getComputedStyle(el.parentElement).borderBottomWidth));
      expect(dividers.slice(0, -1).every((width) => width === "1px")).toBe(true);
      expect(dividers.at(-1)).toBe("0px");

      // The current page is marked, by more than colour.
      const current = links.filter({ hasText: "Home" });
      await expect(current).toHaveAttribute("aria-current", "page");
      expect(await current.evaluate((el) => getComputedStyle(el, "::before").backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
      await expect(links.filter({ hasText: "Teams" })).not.toHaveAttribute("aria-current", "page");

      // The footer is labelled and holds the season picker and the theme switch.
      await expect(panel(page).getByText("Season", { exact: true })).toBeVisible();
      await expect(page.getByRole("combobox", { name: "Selected season" })).toBeVisible();
      await expect(page.getByRole("button", { name: /^Switch to/ })).toBeVisible();
      await expectNoSidewaysScroll(page);
    });

    test("the icon becomes an X while open and the panel leaves with Escape or a tap outside", async ({ page }) => {
      await seasonSlug(page);
      const bars = menuButton(page).locator("line");
      const rotated = () => bars.first().evaluate((el) => getComputedStyle(el).transform !== "none");

      expect(await rotated()).toBe(false);
      await menuButton(page).click();
      await expect.poll(rotated).toBe(true);
      await expect(menuButton(page)).toHaveAttribute("aria-expanded", "true");

      await page.keyboard.press("Escape");
      await expect(panel(page)).toHaveCount(0);
      await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
      await expect.poll(rotated).toBe(false);

      await menuButton(page).click();
      await expect(panel(page)).toBeVisible();
      await page.mouse.click(width / 2, HEIGHT - 20);
      await expect(panel(page)).toHaveCount(0);
    });

    test("the logo is a link to Home that also closes an open menu", async ({ page }) => {
      const season = await seasonSlug(page);
      await expect(logo(page)).toHaveAttribute("href", `/${season}/home`);

      await page.goto(`/${season}/teams`);
      await expect(page.getByTestId("page-name")).toHaveText("Teams");
      await logo(page).click();
      await expect(page).toHaveURL(new RegExp(`/${season}/home$`));
      await expect(page.getByTestId("page-name")).toHaveText("Home");

      // On Home already, the logo still closes the menu.
      await menuButton(page).click();
      await expect(panel(page)).toBeVisible();
      await logo(page).click();
      await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
      await expect(panel(page)).toHaveCount(0);
    });

    test("with reduced motion the menu appears at once", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await seasonSlug(page);
      const samples = await opacityWhileOpening(page);
      // No frame was part-way: it is either not there yet or fully visible.
      expect(samples.filter((value) => value > 0 && value < 1)).toEqual([]);
      expect(samples.at(-1)).toBe(1);
      const links = page.getByRole("navigation", { name: "Sections" }).getByRole("link");
      expect(await links.last().evaluate((el) => getComputedStyle(el.parentElement).transform)).toBe("none");
    });
  });
}

test("from 640px the logo and the wordmark are one link to Home", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: HEIGHT });
  const season = await seasonSlug(page);
  await page.goto(`/${season}/standings`);
  await expect(logo(page)).toContainText("EuroLeague");
  await logo(page).click();
  await expect(page).toHaveURL(new RegExp(`/${season}/home$`));
});

// The open menu on a short phone, a middle one and a tall one: all of it is on screen without scrolling. Its rows are 44px, and 42px on a
// screen 592px tall or less, where ten of them would not otherwise fit.
for (const size of [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 390, height: 844 }]) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test("the open menu fits the screen: eleven tabs, the season picker and the theme switch, without scrolling", async ({ page }) => {
      await seasonSlug(page);
      await menuButton(page).click();
      await expect(panel(page)).toBeVisible();
      // It has finished sliding in once its top is under the bar.
      await expect.poll(() => panel(page).evaluate((el) => Math.round(el.getBoundingClientRect().top))).toBeLessThanOrEqual(48);
      const fit = await panel(page).evaluate((el) => ({
        scrolls: el.scrollHeight > el.clientHeight,
        bottom: Math.round(el.getBoundingClientRect().bottom),
        window: window.innerHeight,
      }));
      expect(fit.scrolls).toBe(false);
      expect(fit.bottom).toBeLessThanOrEqual(fit.window);
      for (const control of [page.getByRole("combobox", { name: "Selected season" }), page.getByRole("button", { name: /^Switch to/ })]) {
        const box = await control.boundingBox();
        expect(box.y + box.height).toBeLessThanOrEqual(fit.window);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      const links = page.getByRole("navigation", { name: "Sections" }).getByRole("link");
      await expect(links).toHaveText(SECTIONS);
      const heights = await links.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(size.height <= 592 ? 40 : 44);
      await expectNoSidewaysScroll(page);
    });

    test("a menu reopened while it is still leaving still closes on a tap outside", async ({ page }) => {
      // The page's clock is ours, so the exit animation can be stopped half way: leaving sets pointer-events to none on the
      // overlay and the panel, and coming back during that must turn them on again.
      await page.clock.install();
      await seasonSlug(page);
      await menuButton(page).click();
      await page.clock.runFor(1000);
      await expect(panel(page)).toBeVisible();

      await page.keyboard.press("Escape");
      await page.clock.runFor(60);
      await menuButton(page).click();
      await page.clock.runFor(1000);

      await expect(menuButton(page)).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator("div.fixed[aria-hidden='true']")).toHaveCSS("pointer-events", "auto");
      await expect(panel(page)).toHaveCSS("pointer-events", "auto");
      const bottom = await panel(page).evaluate((el) => el.getBoundingClientRect().bottom);
      await page.mouse.click(size.width / 2, (bottom + size.height) / 2);
      await page.clock.runFor(1000);
      await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
    });

    test("page content never paints over the open menu, such as the Player hero's accent line", async ({ page }) => {
      const season = await seasonSlug(page);
      await page.goto(`/${season}/players`);
      const link = page.locator('main a[href*="/players/"]').first();
      await expect(link).toBeVisible({ timeout: 30_000 });
      await link.click();
      const accent = page.locator("main section.panel > div[aria-hidden='true']").first();
      await expect(accent).toBeAttached({ timeout: 30_000 });
      await menuButton(page).click();
      await expect(panel(page)).toBeVisible();
      await expect.poll(() => panel(page).evaluate((el) => Math.round(el.getBoundingClientRect().top))).toBeLessThanOrEqual(48);
      // Whatever is drawn at the line's place belongs to the menu, not to the line.
      const hit = await accent.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return { inMenu: Boolean(top?.closest("#site-menu, .app-nav")), isLine: top === el };
      });
      expect(hit.isLine).toBe(false);
      // That is only the line: the header outranks every z-index the page itself uses.
      const stacking = await page.evaluate(() => {
        const header = Number(getComputedStyle(document.querySelector(".app-nav")).zIndex);
        const page = [...document.querySelectorAll("main *")].map((el) => Number(getComputedStyle(el).zIndex)).filter((value) => Number.isFinite(value));
        return { header, highest: Math.max(0, ...page) };
      });
      expect(stacking.header).toBeGreaterThan(stacking.highest);
    });
  });
}
