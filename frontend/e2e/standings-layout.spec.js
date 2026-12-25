import { test, expect } from "@playwright/test";
import { mockLayoutImages } from "./support/layout";

test.beforeAll(async ({ request }) => {
  expect((await (await request.get("http://localhost:3000/api/health")).json()).target).toBe("local");
});
test.beforeEach(async ({ page }) => mockLayoutImages(page));

test("the desktop table aligns ranks, stat headings and view controls", async ({ page }) => {
  await page.setViewportSize({ width: 1520, height: 850 });
  await page.goto("/2025/standings");
  const table = page.locator(".league");
  await expect(table.locator(".club-line").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const alignment = await table.evaluate((el) => {
    const center = (cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      const rect = range.getBoundingClientRect();
      return rect.left + rect.width / 2;
    };
    const headers = el.querySelectorAll("thead .pos b, thead .col");
    const cells = el.querySelector(".club-line").querySelectorAll(".pos b, .col");
    return Array.from(headers, (header, i) => [header.textContent.trim(), Math.abs(center(header) - center(cells[i]))]);
  });
  expect(alignment.filter(([, offset]) => offset > 2)).toEqual([]);
  const modes = await page.getByRole("tablist", { name: "Standings display" }).boundingBox();
  const heading = await page.getByRole("heading", { level: 1 }).boundingBox();
  expect(Math.abs(modes.y + modes.height / 2 - heading.y - heading.height / 2)).toBeLessThan(2);
  const view = await page.getByRole("tablist", { name: "Standings view" }).boundingBox();
  expect(Math.abs(view.x - (await table.boundingBox()).x)).toBeLessThan(2);
});

test.describe("touch filters and pinned rows", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 780 } });
  test("completed season phase names stay inside their tabs", async ({ page }) => {
    await page.goto("/2025/standings");
    const phase = page.getByRole("tablist", { name: "Phase" });
    await expect(phase).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const labels = await phase.getByRole("tab").evaluateAll((tabs) =>
      tabs
        .filter((tab) => {
          const range = document.createRange();
          range.selectNodeContents(tab);
          const text = range.getBoundingClientRect();
          const rect = tab.getBoundingClientRect();
          return text.left < rect.left + 2 || text.right > rect.right - 2;
        })
        .map((tab) => tab.textContent),
    );
    expect(labels).toEqual([]);
  });

  test("tapping a club twice clears both the selection and the simulated hover after horizontal scrolling", async ({ page }) => {
    await page.goto("/2025/standings?mode=advanced");
    const row = page.locator(".stats-grid .club-line").first();
    const button = row.locator(".name-button");
    await expect(button).toBeVisible();
    const modes = await page.getByRole("tablist", { name: "Standings display" }).boundingBox();
    const filters = page.locator(".advanced-filters");
    expect(Math.abs(modes.width - (await filters.boundingBox()).width)).toBeLessThan(2);
    const boxes = await filters.locator("select").evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().top));
    expect(boxes).toHaveLength(3);
    expect(new Set(boxes).size).toBe(1);
    const scroll = page.locator(".stats-scroll");
    await scroll.evaluate((el) => (el.scrollLeft = el.scrollWidth));
    await expect.poll(() => scroll.evaluate((el) => el.scrollLeft)).toBeGreaterThan(80);
    const tap = async () => {
      const box = await button.boundingBox();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    };
    await tap();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await tap();
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(row).not.toHaveClass(/chosen/);
    const fills = await row.evaluate((tr) => {
      const color = (e) => getComputedStyle(e).backgroundColor;
      return [tr, tr.querySelector(".rank-cell"), tr.querySelector("th"), tr.nextElementSibling].map(color);
    });
    expect(new Set(fills).size).toBe(1);
    await expect(button).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  });
});

for (const width of [320, 1440]) {
  test("Explained has space below both selectors at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/2025/standings?mode=advanced");
    if (width === 320) await page.getByRole("combobox", { name: "View", exact: true }).selectOption("explained");
    else await page.getByRole("tab", { name: "Explained", exact: true }).click();
    const tools = page.locator(".explanation-select");
    await expect(tools).toBeVisible();
    const controls = await tools.boundingBox();
    const content = await page.locator(".analysis-layout.explain").boundingBox();
    expect(content.y - controls.y - controls.height).toBeGreaterThanOrEqual(12);
    expect(content.y - controls.y - controls.height).toBeLessThanOrEqual(20);
  });
}

test("split cards share the table's rank and breakdown cards show none", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/2026/standings?view=home");
  const cards = page.locator(".split-leaders");
  const [rates, margins] = [cards.locator("section").nth(0), cards.locator("section").nth(1)];
  await expect(rates.getByRole("button")).toHaveCount(4);
  const table = await page
    .locator(".club-line")
    .evaluateAll((rows) => rows.map((row) => "#" + row.querySelector(".pos b").textContent + row.querySelector(".club-word").textContent));
  const shown = (card) =>
    card
      .getByRole("button")
      .evaluateAll((all) => all.map((b) => b.querySelector("small").textContent + b.querySelector(".club-word").textContent));
  expect(await shown(rates)).toEqual(table.slice(0, 4));
  for (const entry of await shown(margins)) expect(table).toContain(entry);
  await expect(margins).toContainText("Numbers show home rank.");
  await expect(page.getByRole("combobox", { name: "Breakdown" })).toHaveAccessibleDescription("Uses Overall results and replaces Home.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("combobox", { name: "Breakdown" }).selectOption("margins");
  await expect(cards.getByText("Record in games decided by 3 or fewer.")).toBeVisible();
  await expect(cards.locator("button small")).toHaveCount(0);
});

test.describe("phone table", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  // A real finger drag: the browser scrolls, then the columns settle.
  async function swipe(page, locator) {
    const box = await locator.boundingBox();
    const client = await page.context().newCDPSession(page);
    const y = Math.max(box.y, 0) + 120;
    const move = (type, x) => client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    await move("touchStart", 330);
    for (let x = 315; x >= 70; x -= 15) await move("touchMove", x);
    // Lifting mid-movement starts a fling, and emulation spends the next tap on stopping it.
    await page.waitForTimeout(200);
    await move("touchEnd");
  }
  const offset = (scroller) => scroller.evaluate((el) => Math.round(el.scrollLeft));
  // The gap between a control and the space left for it by the pinned cells: negative when any part is covered or cut off.
  const clearance = (page) =>
    page.evaluate(() => {
      const box = document.activeElement.getBoundingClientRect();
      const scroller = document.activeElement.closest(".stats-scroll").getBoundingClientRect();
      const pinned = document.querySelector(".stats-scroll .identity").getBoundingClientRect().right;
      return Math.round(Math.min(box.left - pinned, scroller.right - box.right));
    });

  test("a cutoff button moves keyboard focus to the row it opens", async ({ page }) => {
    await page.goto("/2026/standings");
    const button = page.locator(".boundary").nth(1).getByRole("button").nth(1);
    const rank = (await button.locator("small").textContent()).slice(1);
    await button.focus();
    await page.keyboard.press("Enter");
    const row = page.locator(".club-line.chosen");
    await expect(row.locator(".pos b")).toHaveText(rank);
    const toggle = row.locator(".name-button");
    await expect(toggle).toBeFocused();
    await expect(toggle).toBeInViewport();
    await expect(toggle).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Team page", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.locator(".results-list a").first()).toBeFocused();
  });

  test("tabbing through Advanced headings keeps each whole control clear of the pinned team", async ({ page }) => {
    for (const [section, last] of [
      ["overview", "Average margin"],
      ["factors", "Assist ratio"],
    ]) {
      await page.goto("/2026/standings?mode=advanced&section=" + section);
      const headings = page.locator(".stats-scroll thead button");
      await expect(headings.first()).toBeVisible();
      const count = await headings.count();
      await headings.first().focus();
      for (const key of ["Tab", "Shift+Tab"]) {
        for (let i = 1; i < count; i += 1) {
          await page.keyboard.press(key);
          // Longer than the 140 ms the columns take to settle.
          await page.waitForTimeout(220);
          expect(await clearance(page), key + " " + (await page.evaluate(() => document.activeElement.ariaLabel))).toBeGreaterThanOrEqual(
            -1,
          );
        }
        if (key === "Tab") await expect(page.getByRole("button", { name: "Sort by " + last })).toBeFocused();
      }
    }
  });

  test("a new column set starts at its first column and opening a club keeps the swipe position", async ({ page }) => {
    await page.goto("/2026/standings");
    const table = page.locator(".table-scroll");
    await expect(table.locator(".club-line").first()).toBeVisible();
    await swipe(page, table);
    await expect.poll(() => offset(table)).toBeGreaterThan(80);
    await page.waitForTimeout(250);
    const before = await offset(table);
    const toggle = table.locator(".name-button").nth(1);
    await toggle.tap();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(await offset(table)).toBe(before);
    await toggle.tap();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(await offset(table)).toBe(before);
    await page.getByRole("tab", { name: "Away", exact: true }).tap();
    await expect(page.getByRole("columnheader", { name: "Overall W–L" })).toBeAttached();
    await expect.poll(() => offset(table)).toBe(0);

    await page.goto("/2026/standings?mode=advanced");
    const stats = page.locator(".stats-scroll");
    await expect(stats.locator(".club-line").first()).toBeVisible();
    await swipe(page, stats);
    await expect.poll(() => offset(stats)).toBeGreaterThan(80);
    await page.getByRole("button", { name: "Results", exact: true }).tap();
    await expect(page.getByRole("button", { name: "Sort by Wins", exact: true })).toBeInViewport({ ratio: 1 });
    await page.waitForTimeout(250);
    expect(await offset(stats)).toBe(0);
  });

  test("the pinned heading follows the columns to the last club and still sorts", async ({ page }) => {
    await page.goto("/2026/standings?mode=advanced");
    const stats = page.locator(".scroll-table > .stats-scroll");
    await expect(stats.locator(".club-line")).toHaveCount(20);
    const copy = page.locator(".stuck-head thead");
    await expect(copy).toHaveCount(0);
    await stats
      .locator(".club-line")
      .last()
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect(copy).toBeVisible();
    await swipe(page, stats);
    await page.waitForTimeout(300);
    const drift = await page.evaluate(() => {
      const heads = document.querySelectorAll(".stuck-head th");
      const cells = document.querySelector(".scroll-table .club-line:last-child").cells;
      return Math.max(...Array.from(heads, (th, i) => Math.abs(th.getBoundingClientRect().left - cells[i].getBoundingClientRect().left)));
    });
    expect(drift).toBeLessThanOrEqual(1);
    const nav = await page.locator(".app-nav").boundingBox();
    expect(Math.abs((await copy.boundingBox()).y - nav.y - nav.height)).toBeLessThanOrEqual(1);
    const pace = await page.locator(".stuck-head th").nth(6).boundingBox();
    await page.touchscreen.tap(pace.x + pace.width / 2, pace.y + pace.height / 2);
    await expect(page).toHaveURL(/metric=pace/);
  });

  test("phones show the round's movement and keep the team link clear of the club button", async ({ page }) => {
    await page.goto("/2026/standings");
    await expect(page.locator(".book-caption")).toContainText("Change since last round");
    await expect(page.locator(".pos [aria-label^='Up '], .pos [aria-label^='Down ']").first()).toBeVisible();
    const row = page.locator(".club-line").first();
    const link = row.getByRole("link", { name: / team page$/ });
    await expect(link).toHaveAttribute("href", /^\/2026\/teams\//);
    const [a, b] = [await link.boundingBox(), await row.locator(".name-button").boundingBox()];
    expect(a.width).toBeGreaterThanOrEqual(24);
    expect(b.x - a.x - a.width).toBeGreaterThanOrEqual(4);
  });
});

test("race separates the schedule from the replay and keeps a group's own round numbers", async ({ page, request }) => {
  const get = async (path) => (await request.get("http://localhost:3000/api/seasons/" + path)).json();
  const [{ rounds }, { format }] = await Promise.all([get("2026/phases/RS/standings/race"), get("2026/format")]);
  const last = rounds.at(-1).round;
  const scheduled = format.stages.find((stage) => stage.code === "RS").gamesPerClub;
  expect(scheduled).toBeGreaterThan(last);
  await page.goto("/2026/standings?mode=race");
  const slider = page.getByRole("slider");
  await expect(slider).toHaveAttribute("aria-valuetext", "Round " + last + " of " + scheduled);
  await expect(slider).toHaveAttribute("max", String(last));
  await expect(page.getByRole("button", { name: "Replay to R" + last })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next round" })).toBeDisabled();

  await page.goto("/2012/standings?phase=TS&group=E&mode=race");
  await expect(slider).toHaveAttribute("aria-valuetext", "Top 16: Round 14");
  await expect(page.locator(".graph svg text[text-anchor=middle]").last()).toHaveText("14");
  await page.getByRole("button", { name: "Previous round" }).click();
  await expect(page).toHaveURL(/step=23/);
  await expect(slider).toHaveAttribute("aria-valuetext", "Top 16: Round 13");
  await page.goto("/2012/standings?phase=TS&group=E&mode=advanced");
  await expect(page.locator("#advanced-ranking")).toContainText("through Round 14");
  await expect(page.getByRole("combobox", { name: "Round", exact: true }).locator("option:checked")).toHaveText("R14");
});

test("the race chart lists every named club's positions and labels the gray teams", async ({ page }) => {
  await page.goto("/2025/standings?mode=race");
  const chart = page.locator(".graph svg");
  const positions = page.getByRole("table", { name: "Position after each round" });
  const names = page.locator(".round-info h3");
  await expect(positions.getByRole("columnheader")).toHaveCount(3);
  await expect(positions.getByRole("row")).toHaveCount(39);
  for (const heading of (await positions.getByRole("columnheader").allTextContents()).slice(1)) {
    await expect(chart).toHaveAccessibleName(new RegExp(heading));
  }
  const compare = page.getByRole("combobox", { name: "Compare", exact: true });
  await compare.selectOption("all");
  await expect(names).toHaveCount(1);
  await expect(page.locator(".plot-key")).toContainText("Other teams, for context");
  await compare.selectOption("none");
  await expect(positions.getByRole("columnheader")).toHaveCount(2);
  await expect(page.locator(".plot-key .others")).toHaveCount(0);
});

test("reversing a metric keeps its ranks and Explained keeps the metric", async ({ page }) => {
  await page.goto("/2026/standings?mode=advanced");
  const caption = page.locator("#advanced-ranking");
  const ranks = page.locator(".stats-grid td.rank-cell");
  await expect(caption).toContainText("Highest first. #1 has the highest value. The tick marks the median");
  const order = await ranks.allTextContents();
  await page.getByRole("button", { name: "Sort by Net rating" }).click();
  await expect(caption).toContainText("Lowest first. #1 has the highest value.");
  expect((await ranks.allTextContents()).map(Number).sort((a, b) => a - b)).toEqual(order.map(Number));
  await expect(ranks.first()).toHaveText("20");
  await page.getByRole("button", { name: "Sort by Defensive rating" }).click();
  await page.getByRole("tab", { name: "Explained", exact: true }).click();
  const explain = page.getByRole("combobox", { name: "Explain" });
  await expect(explain).toHaveValue("defensiveRating");
  // Fewer points allowed than average is good, so only the positive values carry the weak color.
  await explain.selectOption("relativeDefensiveRating");
  await expect(page.locator(".bars .book-caption")).toContainText("Relative defense");
  const wrong = await page
    .locator(".bars button")
    .evaluateAll((rows) =>
      rows
        .filter((row) => Boolean(row.querySelector(".negative")) !== row.lastElementChild.textContent.startsWith("+"))
        .map((row) => row.textContent),
    );
  expect(wrong.filter((text) => !/[+-]?0\.0$/.test(text))).toEqual([]);
});

test("closing a club in Ratings leaves only the plot marker", async ({ page }) => {
  await page.goto("/2026/standings?mode=advanced&section=ratings");
  const row = page.locator(".stats-grid .club-line").nth(2);
  const toggle = row.locator(".name-button");
  await expect(page.locator(".stats-grid .club-line.chosen")).toHaveCount(0);
  await toggle.click();
  await expect(row).toHaveClass(/chosen/);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".stats-grid .club-line.chosen")).toHaveCount(0);
  await expect(toggle).toHaveAccessibleName(/highlighted in the plot$/);
  await expect(row.locator(".plot-dot")).toBeVisible();
});

test("a phone without crests shows each club code once beside a named team link", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(/https:\/\/media-cdn\./, (route) => route.abort());
  await page.goto("/2026/standings");
  const row = page.locator(".club-line").first();
  const link = row.getByRole("link", { name: "Olympiacos Piraeus team page" });
  await expect(link.locator("svg")).toBeVisible();
  // innerText leaves out hidden text.
  for (const place of [row.locator("th"), page.locator(".boundary button .club-id").first()]) {
    await expect.poll(() => place.evaluate((el) => el.innerText.trim().split(/\s+/).length)).toBe(1);
  }
});

test("failed results keep the official table, show no invented figures and recover in place", async ({ page }) => {
  let down = true;
  await page.route(/\/phases\/RS\/results/, (route) => (down ? route.fulfill({ status: 503, json: {} }) : route.continue()));
  await page.goto("/2026/standings?detail=PAN");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Game results are unavailable.", { timeout: 20_000 });
  const row = page.locator("#row-PAN");
  await expect(page.locator(".club-line")).toHaveCount(20);
  const official = await row.locator(".n1, .n2").allTextContents();
  expect(official.every((text) => Number(text) > 0)).toBe(true);
  await expect(row.locator(".n10")).toHaveText("—");
  await expect(row.locator(".n11")).toHaveText("—");
  await expect(page.locator(".club-detail")).toContainText("Game results are unavailable.");
  await expect(page.locator(".club-detail dd")).toHaveText(["—", "—", "—", "—"]);
  await page.getByRole("tab", { name: "Home", exact: true }).click();
  await expect(row.locator(".n0")).toHaveText("—");
  await expect(page.locator(".club-line .pos b").first()).toHaveText("—");
  await page.goBack();
  await expect(row.locator(".name-button")).toHaveAttribute("aria-expanded", "true");
  down = false;
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".results-list a")).toHaveCount(5);
  await expect(alert).toHaveCount(0);
  await expect(row.locator(".n11")).toHaveText(/^\d+[WL]$/);
  await expect(page).toHaveURL(/detail=PAN/);
});

test("a failed standings request still offers the full error and retry", async ({ page }) => {
  let down = true;
  await page.route(/\/phases\/RS\/standings$/, (route) => (down ? route.fulfill({ status: 503, json: {} }) : route.continue()));
  await page.goto("/2026/standings");
  await expect(page.getByRole("alert")).toContainText("Could not load standings.", { timeout: 20_000 });
  await expect(page.locator(".club-line")).toHaveCount(0);
  down = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".club-line")).toHaveCount(20);
});

test("the race heading sits between the page title and the club names", async ({ page }) => {
  await page.goto("/2026/standings?mode=race");
  const compare = page.getByRole("combobox", { name: "Compare", exact: true });
  for (const [value, name] of [
    [null, "Positions compared by round"],
    ["all", "Position against all teams"],
    ["none", "Position by round"],
  ]) {
    if (value) await compare.selectOption(value);
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
    const levels = await page.locator(".standings-page :is(h1, h2, h3)").evaluateAll((all) => all.map((h) => Number(h.tagName[1])));
    expect(levels.slice(0, 3)).toEqual([1, 2, 3]);
  }
});
