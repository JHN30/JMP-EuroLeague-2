import { test, expect } from "@playwright/test";
import { ADVANCED, SEASON, TEAM_FLOW, mockGameApi } from "./support/game-fixtures";
import { HEIGHT, findPageOverflow } from "./support/layout";

const crest = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>";
const PAN = { name: "Panathinaikos AKTOR Athens", abbreviatedName: "Panathinaikos", clubCode: "A", crestUrl: crest };
const CZV = { name: "Crvena Zvezda Meridianbet Belgrade", abbreviatedName: "Crvena Zvezda", clubCode: "B", crestUrl: crest };

// 70 scoring plays with lead changes and runs; with `overtime` the last ones are in two overtime periods.
function playByPlay({ overtime = false, plays = 70 } = {}) {
  const events = [];
  let home = 0;
  let road = 0;
  for (let i = 0; i < plays; i++) {
    const scoredByHome = Math.sin(i / 6) + (i % 3 === 0 ? 0.4 : -0.2) > 0;
    if (scoredByHome) home += 2;
    else road += 3;
    const last = overtime ? 6 : 4;
    events.push({
      playType: scoredByHome ? "2FGM" : "3FGM",
      clubCode: scoredByHome ? "A" : "B",
      periodNumber: Math.min(last, 1 + Math.floor((i * last) / plays)),
      markerTime: `0${9 - (i % 9)}:00`,
      eventOrdinal: i,
      pointsA: home,
      pointsB: road,
    });
  }
  return { events };
}

// The game route registered last wins over the one `mockGameApi` registers, so the page gets these clubs and this score.
async function openTab(page, tab, { game = {}, pbp = playByPlay(), mock = {} } = {}) {
  await mockGameApi(page, { playByPlay: pbp, advanced: ADVANCED, teamFlow: TEAM_FLOW, ...mock });
  await page.route(`**/api/seasons/${SEASON}/games/1`, (route) =>
    route.fulfill({
      json: {
        game: {
          gameCode: 1,
          played: true,
          phaseName: "Regular season",
          roundNumber: 12,
          scheduledAt: "2025-01-01T18:00:00Z",
          localTeam: PAN,
          roadTeam: CZV,
          localScore: 112,
          roadScore: 101,
          ...game,
        },
      },
    }),
  );
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto(`/${SEASON}/games/1`);
  await page.getByRole("tab", { name: tab, exact: true }).click();
  await expect(page.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
}

async function atWidths(page, widths, check) {
  for (const width of widths) {
    await test.step(`${width}px`, async () => {
      await page.setViewportSize({ width, height: HEIGHT });
      await check(width);
    });
  }
}

// A chart redraws a frame after the window is resized, so the page may be wider than the screen for that frame.
const expectNoPageOverflow = (page) => expect.poll(async () => (await findPageOverflow(page)).offenders).toEqual([]);

// Words of a shown text that the browser had to cut across two lines (a multi-word text may wrap at its spaces).
const splitWords = (locator) =>
  locator.evaluateAll((elements) => {
    const split = [];
    for (const el of elements) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.parentElement.getClientRects().length || node.parentElement.closest("[aria-hidden=true]")?.getBoundingClientRect().width === 0) continue;
        if (node.parentElement.closest(".sr-only")) continue;
        let index = 0;
        for (const word of node.textContent.split(/(\s+)/)) {
          if (word.trim()) {
            const range = document.createRange();
            range.setStart(node, index);
            range.setEnd(node, index + word.length);
            if (range.getClientRects().length > 1) split.push(word);
          }
          index += word.length;
        }
      }
    }
    return split;
  });

// Whether everything inside each matched element sits inside its box.
const holdsContent = (locator) =>
  locator.evaluateAll((elements) =>
    elements.every((el) => {
      const box = el.getBoundingClientRect();
      return [...el.querySelectorAll("*")].every((child) => {
        const rect = child.getBoundingClientRect();
        return rect.width === 0 || (rect.left >= box.left - 1 && rect.right <= box.right + 1);
      });
    }),
  );

const insideScreen = (locator, width) =>
  locator.evaluateAll(
    (elements, screen) => elements.every((el) => {
      const rect = el.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= screen;
    }),
    width,
  );

const panelOf = (canvas) => canvas.locator("xpath=ancestor::div[contains(@class,'panel')][1]");
const canvasFits = async (page) => {
  const canvas = page.getByRole("img", { name: /Running score margin/ });
  const [box, panel] = await Promise.all([canvas.boundingBox(), panelOf(canvas).boundingBox()]);
  return box.width > panel.width - 72 && box.x + box.width <= panel.x + panel.width && box.x >= panel.x;
};

test("the Game flow tab is compact below 640px, keeps its clubs' names whole and fits the chart to its panel", async ({ page }) => {
  await openTab(page, "Game flow");
  const tab = page.locator("#game-detail-panel");
  // Five headline cards: the lead changes, then each team's biggest lead and best run. There are no turning-point cards.
  await expect(tab.getByText("Panathinaikos AKTOR Athens best run")).toBeAttached();
  await expect(tab.getByRole("heading", { name: "Turning points" })).toHaveCount(0);
  await expect(tab.locator(".grid").first().locator("> .panel")).toHaveCount(5);
  await expect(page.getByRole("img", { name: /Running score margin/ })).toBeVisible();
  const canvas = page.getByRole("img", { name: /Running score margin/ });
  const shown = () => tab.locator(".eyebrow [aria-hidden=true], .font-medium [aria-hidden=true]").evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().width > 0).map((el) => el.textContent));

  await atWidths(page, [320, 390, 639], async (width) => {
    await expectNoPageOverflow(page);
    expect(await insideScreen(tab.locator(".panel"), width)).toBe(true);
    expect(await holdsContent(tab.locator(".panel"))).toBe(true);
    // The short club names are shown in the cards, the full names stay for screen readers.
    expect(new Set(await shown())).toEqual(new Set(["Panathinaikos", "Crvena Zvezda"]));
    await expect(tab.getByText("Panathinaikos AKTOR Athens biggest lead")).toBeAttached();
    expect(await splitWords(tab.locator(".eyebrow, p.font-medium, .muted"))).toEqual([]);
    // Compact: the cards' padding is 12px and the chart is no taller than 256px.
    expect(await tab.locator(".panel").first().evaluate((el) => getComputedStyle(el).paddingTop)).toBe("12px");
    await expect.poll(async () => Math.round((await canvas.boundingBox()).height)).toBeLessThanOrEqual(256);
    await expect.poll(() => canvasFits(page)).toBe(true);
  });

  // The chart follows its panel when the window changes width.
  await atWidths(page, [390, 320], async () => {
    await expect.poll(() => canvasFits(page)).toBe(true);
    await expectNoPageOverflow(page);
  });

  // From 640px: today's sizes, two cards to a row; from 1024px the five cards are one compact row. The cards keep the short
  // names at every width, so their labels stay on one line.
  await atWidths(page, [640, 768, 1024], async (width) => {
    await expectNoPageOverflow(page);
    expect(new Set(await shown())).toEqual(new Set(["Panathinaikos", "Crvena Zvezda"]));
    expect(await tab.locator(".panel").first().evaluate((el) => getComputedStyle(el).paddingTop)).toBe(width >= 1024 ? "12px" : "16px");
    await expect.poll(async () => Math.round((await canvas.boundingBox()).height)).toBeGreaterThanOrEqual(300);
    await expect.poll(() => canvasFits(page)).toBe(true);
    const lefts = await tab.locator(".grid").first().locator("> .panel").evaluateAll((cards) => new Set(cards.map((card) => Math.round(card.getBoundingClientRect().left))).size);
    expect(lefts).toBe(width >= 1024 ? 5 : 2);
  });
});

test("from 1024px the five Game flow cards line up their values, with one-line labels from 1280px, each club's TV code and crest", async ({ page }) => {
  await openTab(page, "Game flow", { game: { localTeam: { ...PAN, tvCode: "PAN" }, roadTeam: { ...CZV, tvCode: "CZV" } } });
  const cards = page.locator("#game-detail-panel .grid").first();
  await expect(cards.getByText("PAN", { exact: true }).first()).toBeVisible();
  await expect(cards.locator("img")).toHaveCount(4);
  const valueTops = () => cards.locator("p.text-2xl").evaluateAll((values) => new Set(values.map((value) => Math.round(value.getBoundingClientRect().top))).size);
  await atWidths(page, [1024, 1100], async () => {
    expect(await valueTops()).toBe(1);
  });
  await atWidths(page, [1280, 1920], async () => {
    expect(await valueTops()).toBe(1);
    const lines = await cards.locator(".eyebrow").evaluateAll((labels) =>
      labels.map((label) => Math.round(label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight))),
    );
    expect(lines).toEqual([1, 1, 1, 1, 1]);
  });
});

test("an overtime game's lead tracker and a game with too few scoring plays fit at 320px", async ({ page }) => {
  await openTab(page, "Game flow", { pbp: playByPlay({ overtime: true }) });
  await expect(page.getByRole("img", { name: /Running score margin/ })).toBeVisible();
  await atWidths(page, [320], async () => {
    await expect.poll(() => canvasFits(page)).toBe(true);
    await expectNoPageOverflow(page);
  });

  await page.unroute(`**/api/seasons/${SEASON}/games/1/play-by-play`);
  await page.route(`**/api/seasons/${SEASON}/games/1/play-by-play`, (route) => route.fulfill({ json: playByPlay({ plays: 1 }) }));
  await page.reload();
  await page.getByRole("tab", { name: "Game flow", exact: true }).click();
  await atWidths(page, [320], async (width) => {
    const note = page.getByText("Not enough play-by-play yet to chart game flow.");
    await expect(note).toBeVisible();
    expect(await insideScreen(note, width)).toBe(true);
    await expectNoPageOverflow(page);
  });
});

test("the Team comparison tab is compact below 640px and every value and average line stays in its half", async ({ page }) => {
  await openTab(page, "Team comparison");
  const tab = page.locator("#game-detail-panel");
  await expect(tab.getByRole("region", { name: "Efficiency", exact: true })).toBeVisible();
  const halves = tab.locator(".grid-cols-2 > .rounded-field");
  const rowPadding = () => tab.locator("section .border-b.border-base-300").first().evaluate((el) => getComputedStyle(el).paddingTop);

  await atWidths(page, [320, 390, 639], async (width) => {
    await expectNoPageOverflow(page);
    expect(await insideScreen(tab.locator(".panel"), width)).toBe(true);
    expect(await holdsContent(halves)).toBe(true);
    expect(await splitWords(tab.locator(".text-xs.font-bold, .micro-label, h3, .muted"))).toEqual([]);
    // Every group's rows are inline rows: 6px top and bottom at every width.
    expect(await rowPadding()).toBe("6px");
    expect(await tab.locator(".panel").first().evaluate((el) => getComputedStyle(el).paddingTop)).toBe("12px");
    // The assisted-baskets line, the season-average and opponent lines, the "Lower is better" marker and the hidden-average note are in view.
    await expect(tab.getByText("19 of 30 (63.3%)")).toBeVisible();
    await expect(tab.getByText(/^Opp allows/).first()).toBeVisible();
    await expect(tab.getByText("Lower is better").first()).toBeVisible();
    await expect(tab.getByText(/Season averages need at least 3 games/)).toBeVisible();
    expect(await insideScreen(tab.getByTestId("points-mix"), width)).toBe(true);
    expect(await holdsContent(tab.locator(".panel"))).toBe(true);
  });

  // Only the rows with a season average keep their bars and ticks.
  const bars = (name) => tab.getByRole("region", { name, exact: true }).locator('[class~="h-1.5"]');
  await expect(bars("Shooting")).toHaveCount(0);
  await expect(bars("Game flow")).toHaveCount(0);
  expect(await bars("Efficiency").count()).toBeGreaterThan(0);

  await atWidths(page, [640, 768, 1024], async () => {
    await expectNoPageOverflow(page);
    expect(await rowPadding()).toBe("6px");
    expect(await tab.locator(".panel").first().evaluate((el) => getComputedStyle(el).paddingTop)).toBe("16px");
  });
  const left = (name) => tab.getByRole("region", { name, exact: true }).evaluate((el) => Math.round(el.getBoundingClientRect().left));
  // The groups stack below lg, traditional first, and sit in two columns from it.
  await atWidths(page, [768], async () => {
    expect(await left("Efficiency")).toBe(await left("Shooting"));
  });
  await atWidths(page, [1024], async () => {
    expect(await left("Efficiency")).not.toBe(await left("Shooting"));
  });
});

// F-07: without play-by-play the event-derived figures are unavailable, not zero; the period scores stay.
const NO_FLOW = /Lead changes, runs and the score flow aren't available/;

test("a played game without play-by-play shows Game flow as unavailable with its period scores", async ({ page }) => {
  await openTab(page, "Game flow", { pbp: { events: [] } });
  await expect(page.getByText(NO_FLOW)).toBeVisible();
  await expect(page.getByText("Lead changes", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Never led")).toHaveCount(0);
  await expect(page.getByRole("img", { name: /Running score margin/ })).toHaveCount(0);
  await expect(page.getByRole("table").first()).toBeVisible();
});

test("a game with play-by-play still shows its flow cards and chart", async ({ page }) => {
  await openTab(page, "Game flow");
  await expect(page.getByText(NO_FLOW)).toHaveCount(0);
  await expect(page.getByText("Lead changes", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: /Running score margin/ })).toBeVisible();
});

test("an archive game with no play-by-play (2000-01, game 8) shows Game flow as unavailable", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto("/2000/games/8");
  await page.getByRole("tab", { name: "Game flow", exact: true }).click();
  await expect(page.getByText(NO_FLOW)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Never led")).toHaveCount(0);
  await expect(page.getByRole("table").first()).toBeVisible();
});
