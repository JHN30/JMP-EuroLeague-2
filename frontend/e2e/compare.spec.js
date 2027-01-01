import { test, expect } from "@playwright/test";

test("Top scorers opens the linked players and keeps the comparison in sync with browser history", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const teamsUrl = "/2026/compare?teamA=BES&teamB=ULK&game=181";
  await page.goto(teamsUrl);
  const clubs = page.getByRole("region", { name: "Clubs compared" });
  await expect(clubs).toBeVisible();
  await expect(page.getByText("Top three scorers per team by points per game", { exact: true })).toBeVisible();

  const sourcePanel = page.locator(".panel", { has: page.getByRole("heading", { name: "Team leaders" }) });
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
  await expect(page).toHaveURL(teamsUrl);
  await expect(clubs.locator('a[href$="-bes"]:visible').last()).toBeVisible();
  await expect(clubs.locator('a[href$="-ulk"]:visible').last()).toBeVisible();
  await page.goForward();
  await expectPlayers();
  await page.reload();
  await expectPlayers();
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

test.describe("Compare Overview quick comparison", () => {
  test.use({ hasTouch: true });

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
