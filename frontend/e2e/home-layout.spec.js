import { test, expect } from "@playwright/test";
import { HEIGHT, findBrokenWords, seasonSlug } from "./support/layout";

async function openHome(page, width) {
  await page.setViewportSize({ width, height: HEIGHT });
  const season = await seasonSlug(page);
  await page.goto(`/${season}/home`);
  await expect(page.getByRole("heading", { name: "Upcoming games" })).toBeVisible();
  await expect(page.locator(".loading, [aria-busy=\"true\"]")).toHaveCount(0, { timeout: 15_000 });
}

const panel = (page, title) => page.locator("section", { has: page.getByRole("heading", { name: title }) });
const top = (locator) => locator.evaluate((element) => element.getBoundingClientRect().top);

test.describe("panel padding", () => {
  for (const { width, padding } of [
    { width: 390, padding: "16px" },
    { width: 640, padding: "20px" },
    { width: 1024, padding: "24px" },
  ]) {
    test(`is ${padding} at ${width}px`, async ({ page }) => {
      await openHome(page, width);
      await expect(panel(page, "League table")).toHaveCSS("padding-left", padding);
      await expect(panel(page, "Upcoming games")).toHaveCSS("padding-left", padding);
    });
  }
});

test.describe("standings", () => {
  for (const width of [390, 768, 1023]) {
    test(`show every row at natural height at ${width}px`, async ({ page }) => {
      await openHome(page, width);
      const list = panel(page, "League table").getByRole("list");
      await expect(list.getByRole("listitem").first()).toBeVisible();
      await expect(list).toHaveCSS("overflow-y", "visible");
      await expect.poll(() => list.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
    });
  }

  for (const width of [1024, 1280]) {
    test(`match the results panel height and scroll inside at ${width}px`, async ({ page }) => {
      await openHome(page, width);
      const standings = panel(page, "League table");
      const results = panel(page, "Latest scores");
      await expect(standings.getByRole("list")).toHaveCSS("overflow-y", "auto");
      await expect
        .poll(async () => Math.abs((await standings.boundingBox()).height - (await results.boundingBox()).height))
        .toBeLessThanOrEqual(1);
    });
  }
});

test.describe("KPI strip", () => {
  for (const width of [320, 390, 639, 640, 768, 1023, 1279]) {
    test(`is a 2x2 grid between the latest scores and the leaders at ${width}px`, async ({ page }) => {
      await openHome(page, width);
      const strip = page.getByTestId("home-kpi-strip");
      const chips = strip.locator(".kpi-chip");
      await expect(chips).toHaveCount(4);
      const boxes = await chips.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
      expect(new Set(boxes.map((box) => Math.round(box.top))).size).toBe(2);
      expect(new Set(boxes.map((box) => Math.round(box.left))).size).toBe(2);
      expect(await strip.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      expect(await findBrokenWords(strip.locator(".name"))).toEqual([]);

      const resultsBottom = await panel(page, "Latest scores").evaluate((el) => el.getBoundingClientRect().bottom);
      const standingsBottom = await panel(page, "League table").evaluate((el) => el.getBoundingClientRect().bottom);
      const stripBox = await strip.evaluate((el) => el.getBoundingClientRect().toJSON());
      expect(stripBox.top).toBeGreaterThanOrEqual(Math.max(resultsBottom, standingsBottom) - 1);
      expect(await top(page.getByRole("group", { name: "Hot right now" }).first())).toBeGreaterThanOrEqual(stripBox.bottom - 1);
    });
  }

  test("is four across at 1280px", async ({ page }) => {
    await openHome(page, 1280);
    const boxes = await page.getByTestId("home-kpi-strip").locator(".kpi-chip").evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
    expect(new Set(boxes.map((box) => Math.round(box.top))).size).toBe(1);
    expect(new Set(boxes.map((box) => Math.round(box.left))).size).toBe(4);
  });
});

test.describe("below 640px", () => {
  // The grid of upcoming games, in tip-off order (the current round's game of the round is highlighted in place).
  const upcoming = (page) => page.getByRole("group", { name: /^Upcoming games$/ }).getByRole("link");

  test("upcoming games show five and a Show more button", async ({ page }) => {
    await openHome(page, 390);
    await expect(upcoming(page)).toHaveCount(5);
    const more = panel(page, "Upcoming games").getByRole("button", { name: /^Show \d+ more$/ });
    await expect(more).toHaveAttribute("aria-expanded", "false");

    await more.click();
    await expect(upcoming(page)).toHaveCount(10);
    const fewer = panel(page, "Upcoming games").getByRole("button", { name: "Show fewer" });
    await expect(fewer).toHaveAttribute("aria-expanded", "true");

    await fewer.click();
    await expect(upcoming(page)).toHaveCount(5);
  });

  for (const width of [320, 390]) {
    test(`upcoming games stack and leader cards are a 2x2 grid, with nothing scrolling sideways, at ${width}px`, async ({ page }) => {
      await openHome(page, width);
      const lefts = await upcoming(page).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
      expect(new Set(lefts).size).toBe(1);

      const leaders = page.getByRole("group", { name: "Hot right now" }).first();
      const boxes = await leaders.locator(".kpi-chip").evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
      expect(boxes).toHaveLength(4);
      // The cards slide up into place one after another, so their tops differ until the entrance settles; a grid that
      // really breaks never reaches two rows and the poll times out.
      const rows = () => leaders.locator(".kpi-chip").evaluateAll((els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().top))).size);
      await expect.poll(rows).toBe(2);
      expect(new Set(boxes.map((box) => Math.round(box.left))).size).toBe(2);
      for (const row of [page.getByRole("group", { name: /^Upcoming games$/ }), leaders]) {
        expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("rows from 640px", () => {
  for (const width of [640, 768]) {
    test(`do not snap or take a tab stop at ${width}px`, async ({ page }) => {
      await openHome(page, width);
      for (const group of [/^Upcoming games$/, /^Hot right now$/]) {
        const row = page.getByRole("group", { name: group }).first();
        await expect(row).toHaveCSS("scroll-snap-type", "none");
        await expect(row).not.toHaveAttribute("tabindex", /.*/);
      }
    });
  }

  test("leader cards are two columns at 768px", async ({ page }) => {
    await openHome(page, 768);
    const cards = await page.getByRole("group", { name: "Hot right now" }).first().evaluate((el) => [...el.children].map((card) => Math.round(card.getBoundingClientRect().left)));
    expect(new Set(cards).size).toBe(2);
  });
});

test.describe("latest scores", () => {
  const cards = (page) => panel(page, "Latest scores").getByRole("link");

  test("show five and a Show more button below 640px", async ({ page }) => {
    await openHome(page, 390);
    await expect(cards(page)).toHaveCount(5);
    const more = panel(page, "Latest scores").getByRole("button", { name: "Show 5 more" });
    await expect(more).toHaveAttribute("aria-expanded", "false");

    await more.click();
    await expect(cards(page)).toHaveCount(10);
    const fewer = panel(page, "Latest scores").getByRole("button", { name: "Show fewer" });
    await expect(fewer).toHaveAttribute("aria-expanded", "true");

    await fewer.click();
    await expect(cards(page)).toHaveCount(5);
  });

  for (const width of [640, 768, 1280]) {
    test(`show all ten with no button at ${width}px`, async ({ page }) => {
      await openHome(page, width);
      await expect(cards(page)).toHaveCount(10);
      await expect(panel(page, "Upcoming games").getByRole("link")).toHaveCount(10);
      await expect(page.getByRole("button", { name: /^Show (\d+ more|fewer)$/ })).toBeHidden();
    });
  }
});

test.describe("game cards", () => {
  for (const width of [390, 768, 1280]) {
    test(`are one height in each panel, each club with its form, at ${width}px`, async ({ page }) => {
      await openHome(page, width);
      for (const title of ["Upcoming games", "Latest scores"]) {
        const cards = panel(page, title).locator(".match-card:visible");
        await expect(cards.first().locator(".match-card-foot")).toBeVisible();
        // The highlighted Game of the round adds a 1px inset ring, nothing more.
        const heights = await cards.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
        expect(Math.max(...heights) - Math.min(...heights), title).toBeLessThanOrEqual(1.5);
      }
      const upcoming = panel(page, "Upcoming games").locator(".match-card:visible");
      if ((await upcoming.count()) > 0) {
        await expect(upcoming.first().getByRole("img", { name: /^Last \d: (win|loss)/ })).toHaveCount(2);
        // Their meeting this season, or before it the home club's home record and the visitor's road record.
        await expect(upcoming.first().locator(".match-card-foot")).toHaveText(/^(Last met|\S+ \d+-\d+ (at home|away))/);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("round in review", () => {
  for (const { width, rows } of [{ width: 390, rows: 2 }, { width: 1280, rows: 2 }]) {
    test(`is a 2x2 grid with the numbers in line at ${width}px`, async ({ page }) => {
      await openHome(page, width);
      const review = page.getByRole("group", { name: "Round in review" });
      test.skip((await review.count()) === 0, "No finished round");
      const cards = review.locator(".kpi-chip");
      await expect(cards).toHaveCount(4);
      const tops = () => cards.evaluateAll((els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().top))).size);
      await expect.poll(tops).toBe(rows);
      // The numbers sit at each card's foot, so a row's numbers line up whatever wraps above them.
      const valueTops = await review.locator(".kpi-chip .value").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
      expect(new Set(valueTops).size).toBe(rows);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});

// From lg the two player panels share a row, the same height, with cards of one height: players after the team cards, never
// split by them.
test("Round in review and Hot right now sit side by side under the team cards at 1280px", async ({ page }) => {
  await openHome(page, 1280);
  const review = panel(page, "Round in review");
  test.skip((await review.count()) === 0, "No finished round");
  const hot = page.locator("section", { has: page.getByRole("group", { name: "Hot right now" }) });
  await expect(hot.locator(".kpi-chip")).toHaveCount(4);
  // The cards slide in and their photos reveal, so the sizes are read once they settle.
  const gap = (values) => Math.max(...values) - Math.min(...values);
  await expect.poll(async () => {
    const [a, b] = [await review.boundingBox(), await hot.boundingBox()];
    return Math.max(Math.abs(a.y - b.y), Math.abs(a.height - b.height));
  }).toBeLessThanOrEqual(1);
  await expect.poll(async () => gap(await page.locator(".home-player-row .kpi-chip").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height)))).toBeLessThanOrEqual(1);
  const [a, b] = [await review.boundingBox(), await hot.boundingBox()];
  expect(b.x).toBeGreaterThan(a.x + a.width - 1);
  const stripBottom = await page.getByTestId("home-kpi-strip").evaluate((el) => el.getBoundingClientRect().bottom);
  expect(a.y).toBeGreaterThanOrEqual(stripBottom - 1);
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

test("every team chip in the KPI strip opens that team's page", async ({ page }) => {
  await openHome(page, 1280);
  const chips = page.getByTestId("home-kpi-strip").locator(".kpi-chip");
  await expect(chips).toHaveCount(4);
  await expect(chips.locator(".name").first()).toBeVisible();
  for (const chip of await chips.all()) {
    await expect(chip).toHaveAttribute("href", /\/teams\/[^/]+$/);
  }
});
