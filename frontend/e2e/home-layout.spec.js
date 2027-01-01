import { test, expect } from "@playwright/test";
import { findPageOverflow, HEIGHT } from "./support/layout";
import { textContrast } from "./support/contrast";
import { serveHome } from "./support/home";

test("first-place numerals have sufficient contrast on Home and Standings in both themes", async ({ page }) => {
  for (const [route, selector] of [["/2026/home", ".rank.rank-1"], ["/2025/standings", ".club-line .pos b"]]) {
    await page.goto(route);
    const leader = page.locator(selector).first();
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

test("Latest scores keep points and blowout badges together with enlarged phone text", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: HEIGHT });
  const scorers = [
    { name: "Ward, Tyson", club: "OLY", opponent: "ASV" },
    { name: "Strazel, Matthew", club: "EFS", opponent: "BAR" },
    { name: "Papagiannis, Georgios", club: "MON", opponent: "VIR" },
  ];
  await serveHome(page, home => {
    home.recent.games = scorers.map(({ name, club, opponent }, index) => ({
      gameCode: index + 1, phaseCode: "RS", roundNumber: 1, played: true,
      localTeam: { clubCode: club }, roadTeam: { clubCode: opponent },
      localScore: 101, roadScore: 75, topScorers: { local: { personName: name, points: 19 } },
    }));
  });
  await page.goto("/2026/home");
  const rows = page.locator("#latest-scores-list .result-row");
  await expect(rows).toHaveCount(scorers.length);
  await page.evaluate(() => document.fonts.ready);
  const names = rows.locator(".match-card-scorer .truncate");
  await expect(names).toHaveCount(scorers.length);
  expect(await names.evaluateAll(els => els.every(el => el.scrollWidth <= el.clientWidth))).toBe(true);
  await page.addStyleTag({ content: ":root { font-size: 22px; } * { transition: none !important; }" });
  expect(await names.last().evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);

  for (const [index, { name, club }] of scorers.entries()) {
    const row = rows.nth(index);
    const [last, first] = name.split(", ");
    await expect(row).toHaveAccessibleName(new RegExp(`${first} ${last}`));
    await expect(row.getByText(`${club} 19 PTS`, { exact: true })).toBeVisible();
    const points = await row.getByText("19 PTS", { exact: true }).boundingBox();
    const badge = await row.getByText("Blowout +26", { exact: true }).boundingBox();
    expect(Math.abs(points.y + points.height / 2 - badge.y - badge.height / 2)).toBeLessThan(2);
    expect(points.x + points.width).toBeLessThanOrEqual(badge.x);
    const footer = row.locator(".match-card-foot");
    expect(await footer.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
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
  await expect(table.locator("img")).toHaveCount(0);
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
  // Without its section, the team stats make their own request.
  await serveHome(page, home => { home.teamStats = null; });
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
  await serveHome(page, home => {
    home.recent.games = [game];
    home.roundHighs = { phaseCode: "RS", roundNumber: 4, cards: [
      { metric: "pir", record: { gameCode: 40, playerName: "Smith, John", clubCode: "VIR", value: 36 } },
    ] };
  });
  await page.route("**/standings/race*", route => route.fulfill({ json: { rounds: [
    { round: 3, standings: [{ clubCode: "VIR", position: 11, groupName: previousGroup }] },
    { round: 4, standings: [{ clubCode: "VIR", position: 8, groupName: "Regular Season" }] },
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

const IMAGES = "https://media-cdn.cortextech.io/home-test";
const portrait = name => `${IMAGES}/${name}.png`;

// One recent game (its Real Madrid TV code differs from the club code) and a round whose PIR leader played in an older game.
// `photos` maps a player to an image name, or null for no photo; an image named "broken" fails to load.
async function serveHomeImages(page, photos = {}) {
  const imageUrl = name => {
    const image = name in photos ? photos[name] : name;
    return image && portrait(image);
  };
  await page.route("https://media-cdn.*/**", route => (route.request().url().includes("broken")
    ? route.fulfill({ status: 404, body: "" })
    : route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="75" height="100"><rect width="75" height="100" fill="blue"/></svg>' })));
  const game = {
    gameCode: 40, phaseCode: "RS", roundNumber: 4, roundName: "Round 4", played: true, scheduledAt: "2026-10-12T18:00:00Z",
    localTeam: { clubCode: "MAD", tvCode: "RMB", name: "Real Madrid", abbreviatedName: "Real Madrid", crestUrl: portrait("crest-mad") },
    roadTeam: { clubCode: "VIR", tvCode: "VIR", name: "Virtus Bologna", abbreviatedName: "Virtus", crestUrl: portrait("crest-vir") },
    localScore: 105, roadScore: 113,
  };
  const high = (metric, name, gameCode = 40) => ({ metric, record: {
    gameCode, personKey: name, playerName: `${name}, Test`, clubCode: "BAR", clubTvCode: "BAR", clubName: "FC Barcelona", value: 20, playerImageUrl: imageUrl(name),
  } });
  const form = name => ({ personKey: name, playerName: `${name}, Test`, clubCode: "BAR", clubName: "FC Barcelona", imageUrl: imageUrl(name), recent: 20, season: 15 });
  await serveHome(page, home => {
    home.recent.games = [game];
    home.roundHighs = { phaseCode: "RS", roundNumber: 4, cards: [
      high("pir", "Best", 31), high("pointsScored", "Scorer"), high("totalRebounds", "Rebounder"), high("assists", "Passer"),
    ] };
    home.form = [{ phaseCode: "RS", games: 5, hasEligiblePlayers: true, leaders: {
      pts: form("FormPoints"), reb: form("FormRebounds"), ast: form("FormAssists"), pir: form("FormPir"),
    } }];
  });
}

async function expectImage(row, name) {
  await row.scrollIntoViewIfNeeded();
  const image = row.locator(`img[src*="/${name}.png"]`);
  await expect(image).toBeVisible();
  await expect(image).toHaveCSS("opacity", "1");
  expect(await image.evaluate(el => el.naturalWidth)).toBeGreaterThan(0);
}

// 320px and the narrow two-column desktop are where the images used to be hidden.
for (const width of [320, 1024]) {
  test(`Home shows crests and every leader's photo at ${width}px`, async ({ page }) => {
    await serveHomeImages(page);
    await page.setViewportSize({ width, height: HEIGHT });
    await page.goto("/2026/home");

    const score = page.locator("#latest-scores-list .result-row");
    await expectImage(score, "crest-mad");
    await expectImage(score, "crest-vir");
    await expect(score.getByText("RMB", { exact: true })).toBeVisible({ visible: width < 640 });
    await expect(score).toHaveAccessibleName(/Real Madrid.*105.*113.*Virtus/);

    const review = page.getByRole("group", { name: "Round in review" });
    await expectImage(review.getByTestId("round-standout"), "Best");
    await expect(review.getByTestId("round-standout")).toHaveAttribute("href", /\/31\?tab=box-score$/);
    for (const name of ["Scorer", "Rebounder", "Passer"]) await expectImage(review.getByRole("link", { name: `Test ${name}` }), name);

    const table = page.getByRole("table", { name: "Hot right now" });
    for (const name of ["FormPoints", "FormRebounds", "FormAssists", "FormPir"]) {
      const link = table.getByRole("link", { name: `Test ${name}` });
      await expectImage(link, name);
      await expect(link).toHaveAttribute("href", /^\/2026\/players\//);
    }
    expect((await findPageOverflow(page)).offenders).toEqual([]);
  });
}

test("Missing and failed player photos leave a crest on the PIR card and text-only rows", async ({ page }) => {
  await serveHomeImages(page, { Best: "broken-best", Scorer: null, Rebounder: "broken-row", FormPoints: null, FormRebounds: "broken-form" });
  await page.setViewportSize({ width: 320, height: HEIGHT });
  await page.goto("/2026/home");
  const review = page.getByRole("group", { name: "Round in review" });
  const standout = review.getByTestId("round-standout");
  await standout.scrollIntoViewIfNeeded();
  // The PIR game is not among the recent ones, so this crest comes from the standings.
  await expect(standout.locator("img")).not.toHaveAttribute("src", /broken/);
  await expect(standout.locator("img")).toHaveCSS("opacity", "1");
  await expectImage(review.getByRole("link", { name: "Test Passer" }), "Passer");
  for (const name of ["Scorer", "Rebounder"]) await expect(review.getByRole("link", { name: `Test ${name}` }).locator("img")).toHaveCount(0);
  const table = page.getByRole("table", { name: "Hot right now" });
  await expectImage(table.getByRole("link", { name: "Test FormPir" }), "FormPir");
  for (const name of ["FormPoints", "FormRebounds"]) await expect(table.getByRole("link", { name: `Test ${name}` }).locator("img")).toHaveCount(0);
});

// Route styles stay loaded after navigation. A hard reload between pages hides these collisions.
test("Team and Postseason visits preserve the Home grid and Standings tiers", async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 1020 });
  await page.goto("/2026/teams/ULK");
  const nav = page.getByRole("navigation", { name: "Sections" });
  await expect(page.locator('[data-fixture-place="team-chip"]')).toBeVisible({ timeout: 15000 });
  await nav.getByRole("link", { name: "Home", exact: true }).click();
  const cards = page.locator("#upcoming-games-list > .match-card");
  await expect(cards.nth(4)).toBeVisible();
  const widths = await cards.evaluateAll(items => items.map(item => item.offsetWidth));
  expect.soft(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
  await nav.getByRole("link", { name: "Postseason" }).click();
  await expect(page.getByText("How the postseason works", { exact: true })).toBeAttached();
  await nav.getByRole("link", { name: "Standings" }).click();
  const tier = page.locator("tr.tier-row-postseason th").first();
  await expect(tier).toBeVisible();
  expect(await tier.evaluate(cell => cell.offsetWidth / cell.closest("table").offsetWidth)).toBeGreaterThan(0.98);
});
