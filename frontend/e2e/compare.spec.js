import { test, expect } from "@playwright/test";

for (const source of ["Top scorers", "Rosters"]) {
  test(`${source} opens the linked players and keeps the comparison in sync with browser history`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const teamsUrl = "/2026/compare?teamA=BES&teamB=ULK&game=181";
    await page.goto(teamsUrl);
    const clubs = page.getByRole("region", { name: "Clubs compared" });
    await expect(clubs).toBeVisible();
    if (source === "Rosters") await page.getByRole("tab", { name: "Rosters" }).click();
    else await expect(page.getByText("Top three scorers per team by points per game", { exact: true })).toBeVisible();

    // During a tab transition Overview can still have a player link for the same pair.
    const sourcePanel = source === "Rosters"
      ? page.getByRole("region", { name: "Position matchups" })
      : page.locator(".panel", { has: page.getByRole("heading", { name: "Team leaders" }) });
    const matchup = sourcePanel.locator('a[href*="/compare?view=players&playerA="]').first();
    const playersUrl = new URL(await matchup.getAttribute("href"), page.url());
    const players = page.getByRole("group", { name: "Players compared" });
    async function expectPlayers() {
      await expect(page).toHaveURL(playersUrl.href);
      await expect(clubs).toHaveCount(0);
      for (const [index, side] of ["playerA", "playerB"].entries()) {
        const id = playersUrl.searchParams.get(side).toLowerCase();
        await expect(players.getByRole("link").nth(index)).toHaveAttribute("href", new RegExp(`-${id}$`));
      }
    }

    await matchup.click();
    await expectPlayers();
    await expect(players).toBeInViewport();
    await page.goBack();
    await expect(page).toHaveURL(source === "Rosters" ? teamsUrl + "&tab=rosters" : teamsUrl);
    await expect(clubs.locator('a[href$="-bes"]:visible').last()).toBeVisible();
    await expect(clubs.locator('a[href$="-ulk"]:visible').last()).toBeVisible();
    await page.goForward();
    await expectPlayers();
    await page.reload();
    await expectPlayers();
  });
}

test("a semifinal does not get the championship label", async ({ page }) => {
  await page.goto("/2025/games/405");
  await expect(page.getByRole("link", { name: "Compare these teams this season" })).toBeVisible();
  await expect(page.getByText(/Championship game/)).toHaveCount(0);
});

test("Final Four tallies exclude postseason ratings and use separate rankings", async ({ page }) => {
  await page.goto("/2025/games/406");
  const final = page.getByText(/Final Four · Championship game · Round 47/);
  await expect(final).toBeVisible();
  await page.getByRole("link", { name: "Compare these teams this season" }).click();
  await expect(page.getByRole("region", { name: "Clubs compared" })).toContainText("Final Four · Championship game · Round 47");
  await expect(page.getByRole("region", { name: "Clubs compared" })).toContainText(/Listed home team: Olympiacos/);
  await expect(page.getByText(/Final Four rankings across 4 clubs on 9 measures/)).toBeVisible();
  await page.getByRole("tab", { name: "Statistics" }).click();

  const phase = page.getByRole("region", { name: "Statistics compared" });
  const postseason = page.getByRole("region", { name: "Postseason ratings" });
  await expect(postseason).toContainText("Olympiacos 5 games · Real 6 games · 10 postseason clubs");
  const margin = postseason.locator("li").filter({ hasText: "Margin of victory" });
  await expect(margin).toContainText("+19.8");
  await expect(margin.getByTitle("1st of 10 clubs")).toBeVisible();
  await expect(phase).toContainText("Olympiacos 2 games · Real 2 games");
  await expect(phase.getByTestId("stats-summary")).toHaveText(/better on 13 · .+ better on 10$/);
  await expect(phase.getByText("Margin of victory")).toHaveCount(0);
  const differential = phase.locator("li").filter({ hasText: "Point differential" });
  await expect(differential).toContainText("+12.5");
  await expect(differential.getByTitle("1st of 4 clubs")).toBeVisible();

  await page.getByLabel("Comparison phase").selectOption("RS");
  await expect(phase.locator("li").filter({ hasText: "Margin of victory" })).toBeVisible();
  await expect(postseason).toHaveCount(0);
  await page.getByRole("tab", { name: "Overview" }).click();
  await expect(page.getByText(/Regular Season rankings across 20 clubs on 16 measures/)).toBeVisible();
});

test("a phase change keeps the game return link on reload but a shared URL opens independently", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/2025/games/406");
  await page.getByRole("link", { name: "Compare these teams this season" }).click();
  const tabs = page.getByRole("tablist", { name: "Comparison section" });
  await expect(tabs.getByRole("tab", { name: "Trends" })).toBeInViewport({ ratio: 1 });
  expect(await tabs.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByLabel("Comparison phase").selectOption("RS");
  await expect(page).toHaveURL(/phase=RS/);
  const shared = page.url();
  await page.reload();
  const back = page.getByRole("link", { name: "Back to game", exact: true });
  await expect(back).toHaveAttribute("href", "/2025/games/406");
  await back.click();
  await expect(page).toHaveURL(/\/2025\/games\/.+-406$/);
  await page.goto(shared);
  await expect(page.getByRole("link", { name: "Choose teams" })).toBeVisible();
});

test("a shared team comparison keeps its tab and phase until the picker opens", async ({ page }) => {
  const pair = "/2025/compare?teamA=OLY&teamB=PAN&phase=RS";
  await page.goto(pair + "&tab=rosters");
  await expect(page.getByRole("tab", { name: "Rosters" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Statistics" }).click();
  await expect(page).toHaveURL(pair + "&tab=statistics");
  await page.reload();
  await expect(page.getByRole("tab", { name: "Statistics" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("link", { name: "Choose teams" }).click();
  await expect(page).toHaveURL("/2025/compare?phase=RS&view=teams");
});

test("an unknown player can be replaced without losing the valid player", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const missing = "unknown".repeat(8);
  await page.route(`**/players/${missing}`, route => route.fulfill({ status: 404, json: {} }));
  await page.goto(`/2025/compare?view=players&playerA=003733&playerB=${missing}`);
  await expect(page.getByText("Abalde, Alberto", { exact: true }).first()).toBeVisible();
  const field = page.getByRole("combobox", { name: "Player B" });
  await expect(field).toHaveAccessibleDescription(`Player B (${missing}) was not found this season. Search for another player.`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await field.fill("Abass");
  await page.getByRole("option", { name: /Abass/i }).first().click();
  await expect(page).toHaveURL(/playerA=003733&playerB=003527/);
  await expect(page.getByRole("group", { name: "Players compared" })).toBeVisible();
});

test("retrying a temporary lookup failure opens the original player comparison", async ({ page }) => {
  await page.route("**/players/003527", route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto("/2025/compare?view=players&playerA=003527&playerB=003733");
  await expect(page.getByRole("alert")).toContainText("Could not load Player A (003527)");
  await expect(page.getByText("Abalde, Alberto", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Retry Player A" }).click();
  await expect(page.getByRole("group", { name: "Players compared" })).toBeVisible();
});

test("switching comparison types keeps keyboard focus on the selected tab", async ({ page }) => {
  await page.goto("/2026/compare");
  const tabs = page.getByRole("tablist", { name: "Comparison type" });
  await tabs.getByRole("tab", { name: "Teams" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/view=players/);
  await expect(tabs.getByRole("tab", { name: "Players" })).toBeFocused();
});

test("custom pickers come first on phones for teams and players", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const view of ["teams", "players"]) {
    await page.goto(`/2026/compare?view=${view}`);
    const panel = page.locator("#comparison-panel");
    await expect(panel.getByRole("heading", { name: `Compare any two ${view}`, exact: true })).toBeVisible();
    await expect(panel.getByText(/^any two (teams|players)$/i)).toHaveCount(0);
    await expect(panel.getByRole("button", { name: /^Compare .+ and / }).first()).toBeVisible();
    const first = panel.locator("button, input").first();
    await expect(first).toHaveAccessibleName(view === "teams" ? "Team A" : "Player A");
    await expect(first).toBeInViewport();
    await expect(page.getByLabel(view === "teams" ? "Team B" : "Player B", { exact: true })).toBeInViewport();
  }
});

test("Compare offers the games of a round, and a game opens the comparison of its two clubs", async ({ page }) => {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) errors.push(message.text());
  });

  // The current season has games still to play, so the coming round is on offer.
  await page.goto("/2026/compare");
  await expect(page.getByRole("region", { name: /^Round/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Compare any two teams" })).toBeVisible();
  const games = page.getByRole("button", { name: /^Compare .+ and .+/ });
  await expect(games.first()).toBeVisible();

  // Opening a game fills both pickers, home club first, and keeps the way back.
  await games.first().click();
  await expect(page).toHaveURL(/teamA=.+&teamB=.+&game=|game=.+/);
  const gamePair = page.url();
  await page.goBack();
  await expect(page).toHaveURL("/2026/compare");
  await expect(games.first()).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(gamePair);
  // The clutter is gone: no pickers or type tabs, just the sections.
  const sections = page.getByRole("tablist", { name: "Comparison section" });
  await expect(sections.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Where each club is stronger", level: 2 })).toBeVisible();

  // The statistics put the two clubs side by side with their places in the league.
  await sections.getByRole("tab", { name: "Statistics" }).click();
  await expect(page.getByTestId("stats-summary")).toHaveText(/ better on \d+ · .+ better on \d+/);
  await expect(page.locator("[title$=' clubs']").filter({ hasText: /^\d+(st|nd|rd|th)$/ }).first()).toBeVisible();
  await expect(page.getByLabel("Team A")).toHaveCount(0);
  await expect(page.getByRole("tablist", { name: "Comparison type" })).toHaveCount(0);

  // The rosters of the two clubs are compared in their own section.
  await sections.getByRole("tab", { name: "Rosters" }).click();
  await expect(page.getByRole("heading", { name: "Rotation depth" })).toBeVisible();
  await page.locator(".profile summary").click();
  await expect(page.getByText("Top 3 scorers combined · PPG")).toBeVisible();
  await expect(page.getByRole("table", { name: /per game/ }).first()).toBeVisible();
  await page.getByRole("button", { name: "Impact", exact: true }).click();
  await expect(page.getByRole("table", { name: /impact/ }).first()).toBeVisible();

  await page.getByRole("link", { name: "Choose teams" }).click();
  await expect(page.getByRole("heading", { name: "Compare any two teams" })).toBeVisible();

  // Two clubs picked by hand open the same comparison.
  // The pickers are comboboxes: the first option clears the pick, so the first club is option 1.
  await page.getByRole("combobox", { name: "Team A" }).click();
  await page.getByRole("listbox", { name: "Team A" }).getByRole("option").nth(1).click();
  await expect(page).toHaveURL(/teamA=/);
  const firstPick = page.url();
  await page.getByRole("combobox", { name: "Team B" }).click();
  await page.getByRole("listbox", { name: "Team B" }).getByRole("option").nth(2).click();
  await expect(sections).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(firstPick);
  await expect(page.getByRole("combobox", { name: "Team B" })).toHaveText(/Select a team/);
  await page.goForward();
  await expect(sections).toBeVisible();

  expect(errors).toEqual([]);
});

test("two players open a comparison with a profile, one Statistics tab with the advanced numbers, and the way back", async ({ page }) => {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) errors.push(message.text());
  });
  const { players } = await (await page.request.get("http://localhost:3000/api/seasons/2025/players?limit=2")).json();

  await page.goto(`/2025/compare?view=players&playerA=${players[0].personKey}&playerB=${players[1].personKey}&tab=rosters`);
  const sections = page.getByRole("tablist", { name: "Comparison section" });
  await expect(sections.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Season line", level: 2 })).toBeVisible();

  await expect(sections.getByRole("tab", { name: "Advanced" })).toHaveCount(0);
  await sections.getByRole("tab", { name: "Statistics" }).click();
  await expect(page.getByRole("heading", { name: "Per 100 possessions", level: 2 })).toBeVisible();

  await page.getByRole("link", { name: "Choose players" }).click();
  await expect(page.getByLabel("Player A")).toBeVisible();

  // The player page offers the way in.
  await page.goto(`/2025/players/${players[0].personKey}`);
  await page.getByRole("link", { name: "Compare with another player" }).click();
  await expect(page).toHaveURL(/view=players&playerA=/);
  expect(errors).toEqual([]);
});

test("the Players tab suggests pairs of leaders and the round's star matchups, each opening its comparison", async ({ page }) => {
  await page.goto("/2026/compare?view=players");
  const pairs = page.getByRole("region", { name: "Suggested pairs" }).getByRole("button");
  await expect(pairs).toHaveCount(4, { timeout: 30_000 });
  for (const [index, stat] of ["points", "pir", "rebounds", "assists"].entries()) {
    await expect(pairs.nth(index)).toHaveAttribute("aria-label", new RegExp(`^Compare .+ and .+, the top two in ${stat} per game$`));
  }
  // The leader comes first: the two values of a pair, best first.
  const values = (await pairs.first().locator("span.font-bold.tabular-nums").allInnerTexts()).map(Number);
  expect(values[0]).toBeGreaterThanOrEqual(values[1]);

  // The coming round's games, each side's best player, as one row per game.
  const { games: next } = await (await page.request.get("http://localhost:3000/api/seasons/2026/games?status=scheduled&order=asc&limit=1")).json();
  const matchups = page.getByRole("region", { name: /^Round|^Star/ }).getByRole("button");
  if (next.length > 0) {
    await expect(page.getByRole("heading", { name: "Player matchups" })).toBeVisible();
    expect(await matchups.count()).toBeGreaterThan(0);
  }

  await page.setViewportSize({ width: 320, height: 640 });
  // A pair opens its comparison, and the way back returns to the suggestions.
  await pairs.first().click();
  await expect(page).toHaveURL(/view=players&playerA=[^&]+&playerB=[^&]+/);
  await expect(page.getByRole("tablist", { name: "Comparison section" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Suggested pairs" })).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL("/2026/compare?view=players");
  await expect(pairs).toHaveCount(4);
  await page.goForward();
  await expect(page.getByRole("tablist", { name: "Comparison section" })).toBeVisible();
  const label = page.getByTestId("page-name");
  await expect(label).toHaveText("Choose players");
  expect(await label.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByRole("link", { name: "Choose players" }).click();
  await expect(pairs).toHaveCount(4);
  if (next.length > 0) {
    await matchups.first().click();
    await expect(page).toHaveURL(/view=players&playerA=[^&]+&playerB=[^&]+/);
    await expect(page.getByRole("tablist", { name: "Comparison section" })).toBeVisible();
  }
});

test("a team comparison names both clubs in a header over every section, each opening its team page", async ({ page }) => {
  await page.goto("/2025/compare?view=teams&teamA=OLY&teamB=PAN");
  const header = page.getByRole("region", { name: "Clubs compared" });
  await expect(header).toBeVisible({ timeout: 30_000 });
  // The two clubs, then the way on to their all-time record.
  const links = header.getByRole("link");
  await expect(links).toHaveCount(3);
  await expect(links.nth(2)).toHaveText("All-time head-to-head");
  await expect(links.nth(0)).toHaveAttribute("href", "/2025/teams/olympiacos-piraeus-oly");
  await expect(links.nth(1)).toHaveAttribute("href", "/2025/teams/panathinaikos-aktor-athens-pan");
  // One header: the page's heading names both clubs, and there is no second header panel above it.
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Compare .+ and .+$/);
  const label = header.getByText("HEAD-TO-HEAD", { exact: true });
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(label).toBeInViewport({ ratio: 1 });
    const [left, middle, right] = await Promise.all([links.nth(0), label, links.nth(1)].map(item => item.boundingBox()));
    expect(left.x + left.width).toBeLessThanOrEqual(middle.x);
    expect(right.x).toBeGreaterThanOrEqual(middle.x + middle.width);
  }

  for (const section of ["Statistics", "Rosters", "Trends", "Overview"]) {
    await page.getByRole("tab", { name: section, exact: true }).click();
    await expect(header).toBeVisible();
  }
  await links.nth(1).click();
  await expect(page).toHaveURL(/\/2025\/teams\/panathinaikos-aktor-athens-pan$/);
});

test("a game's comparison shows each club's place and record, the venue records, streaks and the game among the meetings", async ({ page }) => {
  const { games: next } = await (await page.request.get("http://localhost:3000/api/seasons/2026/games?status=scheduled&order=asc&limit=1")).json();
  test.skip(next.length === 0 || next[0].phaseCode !== "RS", "needs an upcoming regular-season game");
  const [game] = next;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/2026/compare?teamA=${game.localTeam.clubCode}&teamB=${game.roadTeam.clubCode}&game=${game.gameCode}`);
  const header = page.getByRole("region", { name: "Clubs compared" });
  await expect(header.getByText(/^\d+(st|nd|rd|th) · \d+-\d+$/)).toHaveCount(2, { timeout: 30_000 });
  await expect(header.getByRole("link", { name: "Game preview" })).toBeVisible();

  await expect(header).toContainText("Listed home team");
  const form = page.locator(".panel", { has: page.getByRole("heading", { name: "Recent results" }) });
  await expect(form.getByText(/^Home (\d+-\d+|—)$/)).toHaveCount(2, { timeout: 30_000 });
  await expect(form.locator(".text-primary").filter({ hasText: /^(Home|Away) / })).toHaveCount(0);
  await expect(form.getByRole("heading", { name: "Recent results", level: 2 })).toBeVisible();
  await expect(form.getByLabel(/^Streak: \d+ (win|wins|loss|losses)$/)).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Home record" })).toHaveCount(0);

  // The game being previewed is marked among the meetings.
  const meetings = page.locator(".panel", { has: page.getByText("MEETINGS", { exact: true }) });
  await expect(meetings.locator(`a[href*="/games/"][href$="-${game.gameCode}"]`).getByText("This game")).toBeVisible();
  await expect(meetings.getByText("This game")).toHaveCount(1);
});


for (const [tab, endpoint, missing] of [
  ["overview", "advanced/standings*", "advanced measures"],
  ["statistics", "phases/RS/standings", "wins and win percentage"],
]) {
  test(`team ${tab} withholds an incomplete tally until ${missing} load`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let fail = true;
    const gate = Promise.withResolvers();
    await page.route(`**/seasons/2025/${endpoint}`, async (route) => {
      await gate.promise;
      return fail ? route.fulfill({ status: 503, json: {} }) : route.continue();
    });
    await page.goto(`/2025/compare?teamA=OLY&teamB=MAD&phase=RS&tab=${tab}`);
    const tally = tab === "overview" ? page.getByText("Where each club is stronger") : page.getByTestId("stats-summary");
    await expect(page.getByText(new RegExp("Loading .*" + missing))).toBeVisible();
    await expect(tally).toHaveCount(0);
    gate.resolve();
    const error = page.getByRole("alert").filter({ hasText: missing });
    await expect(error).toBeVisible({ timeout: 15000 });
    await expect(tally).toHaveCount(0);
    if (tab === "statistics") await expect(page.locator("li").filter({ hasText: "Point differential" }).first()).toBeVisible();
    fail = false;
    await error.getByRole("button", { name: "Retry" }).click();
    await expect(tally).toBeVisible();
    await expect(error).toHaveCount(0);
    if (tab === "overview") await expect(page.getByText(/on 16 measures/)).toBeVisible();
  });
}

test("the header tracks both clubs' historical groups and drops table ranks in the Final Four", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 820 });
  const header = page.getByRole("region", { name: "Clubs compared" });
  const phase = page.getByLabel("Comparison phase");
  await page.goto("/2005/compare?teamA=OLY&teamB=PAN&phase=RS");
  await expect(header).toContainText(/Regular Season Group B\s*5th · 7-7/);
  await expect(header).toContainText(/Regular Season Group C\s*1st · 12-2/);
  await phase.selectOption("TS");
  await expect(header).toContainText(/Top 16 Group D\s*2nd · 4-2/);
  await expect(header).toContainText(/Top 16 Group G\s*1st · 3-3/);
  await expect(header).not.toContainText("Regular Season");

  await page.goto("/2025/compare?teamA=OLY&teamB=MAD&phase=RS");
  await expect(header).toContainText(/Regular Season\s*1st · 26-12/);
  await expect(header).not.toContainText("Group");
  await phase.selectOption("FF");
  await expect(header).toContainText("Final Four");
  await expect(header).not.toContainText(/Regular Season|\d+(st|nd|rd|th) ·/);
});

test.describe("matchup definitions", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("touch and focus expose the same definition", async ({ page }) => {
    await page.goto("/2025/compare?teamA=OLY&teamB=PAN&phase=RS");
    const metric = page.locator("main li .header-tip-label").first();
    await metric.tap();
    const tip = page.getByRole("tooltip");
    await expect(tip).toBeVisible();
    const definition = await tip.innerText();
    expect(definition.length).toBeGreaterThan(10);
    await metric.tap();
    await expect(tip).toHaveCount(0);
    await metric.focus();
    await expect(tip).toHaveText(definition);
    await expect(metric).toHaveAccessibleDescription(definition);
  });
});

test("a linked game must match both teams in either order", async ({ page }) => {
  await page.goto("/2025/compare?teamA=OLY&teamB=PAN&game=406");
  await expect(page.getByText(/linked game was between different teams/)).toBeVisible();
  const clubs = page.getByRole("region", { name: "Clubs compared" });
  await expect(clubs).not.toContainText("Listed home team");
  await expect(page.getByRole("link", { name: "Game overview" })).toHaveCount(0);
  await page.goto("/2025/compare?teamA=MAD&teamB=OLY&game=406");
  await expect(clubs).toContainText("Listed home team: Olympiacos");
  await expect(page.getByRole("link", { name: "Game overview" })).toBeVisible();
});

test("a duplicate team link keeps one pick and asks for another opponent", async ({ page }) => {
  const path = "/2025/compare?teamA=OLY&teamB=OLY&game=406";
  await page.goto(path);
  await expect(page.getByText(/Choose a different opponent/)).toBeVisible();
  const first = page.getByRole("combobox", { name: "Team A" });
  const second = page.getByRole("combobox", { name: "Team B" });
  await expect(first).toContainText("Olympiacos");
  await expect(second).toContainText("Select a team");
  await second.click();
  await expect(page.getByRole("option", { name: /Olympiacos/ })).toHaveCount(0);
  await page.getByRole("option", { name: /Real Madrid/ }).click();
  await expect(page).toHaveURL("/2025/compare?teamA=OLY&teamB=MAD&view=teams");
  await expect(page.getByRole("region", { name: "Clubs compared" })).toBeVisible();
  await page.goto(path);
  await first.click();
  await page.getByRole("option", { name: /Real Madrid/ }).click();
  await expect(page).toHaveURL("/2025/compare?teamA=MAD&view=teams");
});

for (const side of ["A", "B"]) {
  test(`an unknown team in slot ${side} can be replaced without losing the other club`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    const other = side === "A" ? "B" : "A";
    await page.goto(`/2025/compare?team${side}=ZZZ&team${other}=OLY`);
    const notice = page.getByText(`Team ${side} (ZZZ) is unavailable this season.`);
    await expect(notice).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Team " + other })).toContainText("Olympiacos");
    await page.getByRole("combobox", { name: "Team " + side }).click();
    await page.getByRole("option", { name: /Real Madrid/ }).click();
    await expect(page.getByRole("region", { name: "Clubs compared" })).toBeVisible();
    await expect(notice).toHaveCount(0);
    await expect(page).toHaveURL(url => url.searchParams.get("team" + other) === "OLY" && url.searchParams.get("team" + side) === "MAD");
  });
}

test("player search cannot commit a stale result and recovers from a failed query", async ({ page }) => {
  let fail = true;
  await page.route(/\/api\/seasons\/2026\/players\?.*search=/, async route => {
    const search = new URL(route.request().url()).searchParams.get("search");
    if (search === "Nunn" && fail) {
      fail = false;
      return route.fulfill({ status: 503, json: {} });
    }
    const player = search === "Nunn" ? { name: "Nunn, Kendrick", personKey: "012774" } : { name: "Vezenkov, Sasha", personKey: "003469" };
    return route.fulfill({ json: { players: [player] } });
  });
  await page.goto("/2026/compare?view=players");
  const input = page.getByRole("combobox", { name: "Player A" });
  await input.fill("Vezenkov");
  await expect(page.getByRole("option", { name: /Vezenkov/ })).toBeVisible();
  await input.fill("Nunn");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Could not search for players");
  await expect(page).not.toHaveURL(/playerA=/);
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(input).toHaveValue("Nunn");
  await expect(page.getByRole("option", { name: /Nunn/ })).toBeVisible();
  await input.press("Enter");
  await expect(page).toHaveURL(/playerA=012774/);
  await expect(page.getByRole("combobox", { name: "Player B" })).toBeFocused();
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await expect(input).toBeFocused();
});

test("duplicate player links ask for a different player B", async ({ page }) => {
  await page.goto("/2025/compare?view=players&playerA=003527&playerB=003527");
  await expect(page.getByText(/Choose a different opponent for Player B/)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Player B" })).toBeVisible();
  await expect(page.getByRole("tablist", { name: "Comparison section" })).toHaveCount(0);
});

test.describe("Compare Overview quick comparison", () => {
  test.use({ hasTouch: true });
  test("Recent results honors the last quick selection and reduced motion", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/2026/compare?teamA=ULK&teamB=PAN&phase=RS");
    const options = page.getByRole("group", { name: "Recent results" });
    const ten = options.getByRole("button", { name: "Last 10" });
    const five = options.getByRole("button", { name: "Last 5" });
    const games = page.locator(".overview-result");
    await expect(games).toHaveCount(10);

    // Both choices can arrive before the browser has finished its first snapshot.
    await options.getByRole("button").evaluateAll(async ([short, long]) => {
      long.click();
      short.click();
      await document.activeViewTransition?.finished;
    });
    await expect(five).toHaveAttribute("aria-pressed", "true");
    await expect(games).toHaveCount(10);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await ten.press("Enter");
    await expect(ten).toBeFocused();
    await expect(games).toHaveCount(20);
    expect(await page.evaluate(() => Boolean(document.activeViewTransition))).toBe(false);
    await five.tap();
    await expect(games).toHaveCount(10);
    expect(errors).toEqual([]);
  });

  test("Last 10 stacks meetings under leaders on desktop and keeps the selected category", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/2026/compare?teamA=ULK&teamB=PAN&phase=RS");
    const panel = (name) => page.locator("main .panel", { has: page.getByRole("heading", { name, exact: true }) });
    const results = panel("Recent results");
    const leaders = panel("Team leaders");
    const meetings = panel("MEETINGS");
    const rebounds = leaders.getByRole("button", { name: "REB" });
    await rebounds.click();
    await expect(meetings).toBeVisible();
    const bounds = () => Promise.all([results, leaders, meetings].map((item) => item.boundingBox()));
    await results.getByRole("button", { name: "Last 10" }).click();
    await expect(results.getByRole("link")).toHaveCount(20);
    const [ten, right, stacked] = await bounds();
    expect(stacked.x).toBeCloseTo(right.x);
    expect(stacked.width).toBeCloseTo(right.width);
    expect(stacked.y).toBeGreaterThan(right.y + right.height);
    expect(stacked.y).toBeLessThan(ten.y + ten.height);

    await page.setViewportSize({ width: 390, height: 844 });
    const [phoneResults, phoneLeaders, phoneMeetings] = await bounds();
    expect(phoneLeaders.y).toBeGreaterThan(phoneResults.y + phoneResults.height);
    expect(phoneMeetings.y).toBeGreaterThan(phoneLeaders.y + phoneLeaders.height);

    await page.setViewportSize({ width: 1440, height: 900 });
    await results.getByRole("button", { name: "Last 5" }).click();
    await expect(results.getByRole("link")).toHaveCount(10);
    const [five, beside, full] = await bounds();
    expect(full.x).toBeCloseTo(five.x);
    expect(full.x + full.width).toBeCloseTo(beside.x + beside.width);
    await expect(rebounds).toHaveAttribute("aria-pressed", "true");
  });

  for (const [type, query] of [
    ["teams", "teamA=ULK&teamB=PAN"],
    ["players", "view=players&playerA=007831&playerB=003842"],
  ]) {
    test(`${type} show values, ranks and the same profile by touch and keyboard`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 850 });
      await page.goto(`/2026/compare?phase=RS&${query}`);
      const stats = page.getByRole("region", { name: "Season comparison" });
      const first = stats.getByRole("listitem").first();
      await expect(first).toContainText("Points");
      const values = await first.locator("b").allTextContents();
      expect(values).toHaveLength(2);
      await stats.getByRole("button", { name: "Ranks", exact: true }).tap();
      await expect(first.locator("b")).toHaveText([/^#\d+$/, /^#\d+$/]);
      await stats.getByRole("button", { name: "Biggest gaps" }).tap();
      const gaps = await stats.locator(".measure-name small").allTextContents();
      expect(gaps.length).toBe(6);
      const distances = gaps.map((label) => parseInt(label, 10) || 0);
      expect(distances).toEqual([...distances].sort((a, b) => b - a));
      await stats.getByRole("button", { name: /Show all/ }).tap();
      expect(await stats.getByRole("listitem").count()).toBeGreaterThan(6);
      await stats.getByRole("button", { name: "Averages" }).tap();
      await expect(first.locator("b")).toHaveText(values);

      const profile = page.getByRole("region", { name: "Season profile" });
      await profile.getByRole("button", { name: /^Assists/ }).tap();
      const selected = profile.locator("[aria-live]");
      await expect(selected).toContainText("Assists");
      const assists = stats.getByRole("listitem").filter({ hasText: "Assists" });
      await expect(selected.locator("b")).toHaveText(await assists.locator("b").allTextContents());
      const shooting = profile.getByRole("button", { name: /^Shooting/ });
      await shooting.focus();
      await page.keyboard.press("Enter");
      await expect(shooting).toHaveAttribute("aria-pressed", "true");
      await expect(selected).toContainText(type === "teams" ? "Effective FG%" : "True shooting %");
      const recent = page.getByRole("group", { name: type === "teams" ? "Recent results" : "Recent form" });
      const games = page.locator(type === "teams" ? "a.overview-result" : "a.player-form-row");
      await expect(games).toHaveCount(10);
      await recent.getByRole("button", { name: "Last 10" }).tap();
      await expect(games).toHaveCount(20);
      if (type === "teams") {
        const leaders = page.getByRole("group", { name: "Leader category" });
        await leaders.getByRole("button", { name: "REB" }).tap();
        await expect(page.getByText("Top three per team by rebounds per game")).toBeVisible();
        await expect(page.locator(".leader-pair a[href*='playerA=']")).toHaveCount(3);
      }
      await page.setViewportSize({ width: 320, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    });
  }
});
