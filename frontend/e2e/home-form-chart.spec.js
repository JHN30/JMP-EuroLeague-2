import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";
import { textContrast } from "./support/contrast";

async function checkEmphasis(page, labels) {
  await page.addStyleTag({ content: "* { transition: none !important; }" });
  for (const theme of ["light-euroleague", "dark-euroleague"]) {
    await page.evaluate(name => { document.documentElement.dataset.theme = name; }, theme);
    for (const label of labels) {
      await expect(label).toBeVisible();
      await expect(label).toHaveCSS("opacity", "1");
      expect(await label.evaluate(textContrast), theme).toBeGreaterThanOrEqual(4.5);
    }
  }
}

// Home's live-data sections (the League table's form, Game of the round, Round in review and the player names), read against the API.
const API = "http://localhost:3000/api/seasons";

test("Home's smaller API responses preserve the standings and form card data", async ({ request }) => {
  async function read(path, seasonCode = "2026") {
    const response = await request.get(`${API}/${seasonCode}${path}`);
    expect(response.ok()).toBe(true);
    return response.json();
  }

  // 2013's grouped Top 16 has clubs level on wins, which Home's most-wins card separates by points difference.
  for (const [seasonCode, phaseCode] of [["2026", "RS"], ["2013", "TS"]]) {
    const [full, summary] = await Promise.all([
      read(`/phases/${phaseCode}/standings`, seasonCode),
      read(`/phases/${phaseCode}/standings?view=summary`, seasonCode),
    ]);
    expect(summary.round).toBe(full.round);
    expect(summary.standings).toEqual(full.standings.map((entry) => ({
      clubCode: entry.clubCode,
      clubName: entry.clubName,
      clubTvCode: entry.clubTvCode,
      crestUrl: entry.crestUrl,
      groupName: entry.groupName,
      basic: entry.basic && {
        position: entry.basic.position,
        gamesPlayed: entry.basic.gamesPlayed,
        gamesWon: entry.basic.gamesWon,
        gamesLost: entry.basic.gamesLost,
        pointsDifference: entry.basic.pointsDifference,
        lastTenRecord: entry.basic.lastTenRecord,
      },
      aheadBehind: { half1Behind: entry.aheadBehind?.half1Behind ?? null },
      margins: { pointDifference1To5: entry.margins?.pointDifference1To5 ?? null },
      form: entry.form.slice(-5),
    })));
  }

  const [form, highlights] = await Promise.all([
    read("/leaders/form?phase=RS&games=5"),
    read("/leaders/form?phase=RS&games=5&view=highlights"),
  ]);

  const eligible = form.players.filter((player) => player.recentGames >= 5);
  expect(highlights.hasEligiblePlayers).toBe(eligible.length > 0);
  for (const stat of ["pts", "reb", "ast", "pir"]) {
    const best = eligible.filter((player) => player.recent[stat] != null)
      .sort((left, right) => right.recent[stat] - left.recent[stat])[0];
    expect(highlights.leaders[stat]).toEqual(best ? {
      personKey: best.personKey,
      playerName: best.playerName,
      clubCode: best.clubCode,
      clubName: best.clubName,
      imageUrl: best.imageUrl,
      recent: best.recent[stat],
      season: best.season[stat],
    } : null);
  }
});

async function liveSeason(page) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  return { slug, code };
}

const get = async (page, path) => (await page.request.get(`${API}/${path}`)).json();

test("each League table row shows its club's last five results", async ({ page }) => {
  const { slug, code } = await liveSeason(page);
  const { standings } = await get(page, `${code}/phases/RS/standings`);
  const word = { W: "win", L: "loss" };
  const expected = new Map(
    standings.map((entry) => {
      const form = [...(entry.form ?? [])].sort((a, b) => a.resultOrdinal - b.resultOrdinal).slice(-5);
      return [entry.clubCode, form.length ? `Last ${form.length}, oldest first: ${form.map((f) => word[f.result] ?? "unknown").join(", ")}` : null];
    }),
  );

  await page.goto(`/${slug}/home`);
  const table = page.locator("section", { has: page.getByRole("heading", { name: "League table" }) }).getByRole("list");
  await expect(table.getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });
  const rows = await table.getByRole("listitem").evaluateAll((els) =>
    els.map((el) => ({
      code: el.querySelector("a").getAttribute("href").split("/").at(-1).split("-").at(-1).toUpperCase(),
      form: el.querySelector(".team-form")?.getAttribute("aria-label") ?? null,
      letters: el.querySelector(".team-form")?.textContent ?? "",
    })),
  );
  expect(rows.length).toBe(standings.length);
  for (const row of rows) {
    expect(row.form, row.code).toBe(expected.get(row.code));
    if (row.form) {
      expect(row.letters).toMatch(/^[WL]{1,5}$/);
      expect(row.form).toBe(`Last ${row.letters.length}, oldest first: ${[...row.letters].map(letter => word[letter]).join(", ")}`);
    }
  }
  await expect(page.getByText("Last five, oldest first")).toHaveCount(0);
  await expect(page.locator("#standings").getByText(/^(Win|Loss)$/)).toHaveCount(0);
  const fixtures = page.getByRole("group", { name: "Upcoming games" });
  await expect(fixtures.locator(".team-form .is-win").first()).toHaveText("W");
  await expect(fixtures.locator(".team-form .is-loss").first()).toHaveText("L");
  for (const form of await fixtures.locator(".team-form").all()) {
    const letters = await form.textContent();
    expect(letters).toMatch(/^[WL]{1,5}$/);
    await expect(form).toHaveAttribute("aria-label",
      `Last ${letters.length}, oldest first: ${[...letters].map(result => word[result]).join(", ")}`);
  }
});

test("Round in review shows the newest finished round's best games, each opening its game", async ({ page }) => {
  const { slug, code } = await liveSeason(page);
  const { games: played } = await get(page, `${code}/games?status=played&order=desc&limit=1`);
  const { games: next } = await get(page, `${code}/games?status=scheduled&order=asc&limit=1`);
  const latest = played[0];
  test.skip(!latest, "Nothing played yet");
  const underWay = next[0]?.phaseCode === latest.phaseCode && next[0]?.roundNumber === latest.roundNumber;
  const round = underWay ? latest.roundNumber - 1 : latest.roundNumber;

  await page.goto(`/${slug}/home`);
  await expect(page.getByRole("heading", { name: "Latest scores" })).toBeVisible({ timeout: 30_000 });
  const review = page.getByRole("group", { name: "Round in review" });
  if (round < 1) {
    await expect(page.getByRole("heading", { name: "Round in review" })).toHaveCount(0);
    return;
  }
  const { cards } = await get(page, `${code}/season-highs?phase=${latest.phaseCode}&round=${round}`);
  const byMetric = new Map(cards.map((card) => [card.metric, card.record]));
  await expect(review.locator('a[href*="tab=box-score"]')).toHaveCount(4, { timeout: 30_000 });
  const pir = byMetric.get("pir");
  const featured = review.getByTestId("round-standout");
  await expect(featured.locator(".round-high-label")).toHaveText("Highest Performance Index Rating");
  await checkEmphasis(page, [featured.locator(".round-high-label"), page.locator(".result-winner").first(), page.locator("main .eyebrow").first()]);
  await expect(featured.locator(".round-value")).toHaveText(String(Number(pir.value)));
  await expect(featured).toHaveAttribute("href", new RegExp(`${pir.gameCode}[?]tab=box-score$`));
  const values = await review.locator(".round-value").allTextContents();
  expect(values).toEqual(["pir", "pointsScored", "totalRebounds", "assists"].map((metric) => String(Number(byMetric.get(metric).value))));
});

test("season highs take a round, checked as the games route checks it", async ({ page }) => {
  const { code } = await liveSeason(page);
  const all = await get(page, `${code}/season-highs`);
  const { games } = await get(page, `${code}/games?status=played&order=desc&limit=1`);
  test.skip(games.length === 0, "Nothing played yet");
  const { phaseCode, roundNumber } = games[0];
  const one = await get(page, `${code}/season-highs?phase=${phaseCode}&round=${roundNumber}`);
  const { games: roundGames } = await get(page, `${code}/games?phase=${phaseCode}&round=${roundNumber}&limit=100`);
  const codes = new Set(roundGames.map((game) => game.gameCode));
  for (const card of one.cards) {
    if (card.record) expect(codes.has(card.record.gameCode), card.metric).toBe(true);
    const season = all.cards.find((entry) => entry.metric === card.metric).record;
    if (card.record && season) expect(Number(card.record.value)).toBeLessThanOrEqual(Number(season.value));
  }
  for (const [query, status, errorCode] of [
    ["?round=3", 400, "INVALID_ROUND"],
    ["?phase=RS", 400, "INVALID_ROUND"],
    ["?phase=RS&round=0", 400, "INVALID_ROUND"],
    ["?phase=RS&round=999", 404, "ROUND_NOT_FOUND"],
  ]) {
    const response = await page.request.get(`${API}/${code}/season-highs${query}`);
    expect(response.status(), query).toBe(status);
    expect((await response.json()).error.code, query).toBe(errorCode);
  }
});

test("Game of the round is the current round's biggest game, picked once for the whole round and shown in tip-off order", async ({ page }) => {
  const { slug, code } = await liveSeason(page);
  const { games } = await get(page, `${code}/games?status=scheduled&order=asc&limit=10`);
  test.skip(games.length === 0 || games[0].phaseCode !== "RS", "No regular-season round is under way");
  const round = games[0].roundNumber;
  const { games: roundGames } = await get(page, `${code}/games?phase=RS&round=${round}&limit=50`);
  const { standings } = await get(page, `${code}/phases/RS/standings`);
  // Records before the round: the table's, minus each club's result in the round when it is played.
  const before = new Map(standings.map((entry) => [entry.clubCode, { won: entry.basic.gamesWon, played: entry.basic.gamesPlayed }]));
  for (const game of roundGames.filter((entry) => entry.played)) {
    for (const [club, won] of [[game.localTeam.clubCode, game.localScore > game.roadScore], [game.roadTeam.clubCode, game.roadScore > game.localScore]]) {
      const record = before.get(club);
      before.set(club, { won: record.won - (won ? 1 : 0), played: record.played - 1 });
    }
  }
  const eligible = roundGames.filter((game) => before.get(game.localTeam.clubCode)?.played && before.get(game.roadTeam.clubCode)?.played);
  test.skip(eligible.length === 0, "No club had played before this round");
  const combined = (game) => before.get(game.localTeam.clubCode).won + before.get(game.roadTeam.clubCode).won;
  const most = Math.max(...eligible.map(combined));

  await page.goto(`/${slug}/home`);
  const grid = page.getByRole("group", { name: /^Upcoming games$/ });
  await expect(grid.getByRole("link").first()).toBeVisible({ timeout: 30_000 });
  const featured = grid.getByTestId("game-of-the-round");
  const gameCodeFromLink = href => Number(new URL(href, page.url()).pathname.split("-").at(-1));
  const upcomingTop = eligible.filter((game) => !game.played && combined(game) === most);
  const playedTop = eligible.filter((game) => game.played && combined(game) === most);
  if (upcomingTop.length === 0) {
    // The round's pick is already played: no upcoming card is highlighted, not even a later round's.
    await expect(featured).toHaveCount(0);
  } else {
    await expect(featured).toHaveCount(1);
    // The featured badge keeps the selection reason available to screen readers and on hover.
    const badge = featured.locator(".match-card-head .match-card-featured-label");
    const reason = /Game of the round: \d+(st|nd|rd|th) vs \d+(st|nd|rd|th) · \d+-\d+ vs \d+-\d+/;
    await expect(badge).toContainText("Top game");
    await expect(badge.locator(".sr-only")).toHaveText(reason);
    await expect(badge).toHaveAttribute("title", reason);
    await checkEmphasis(page, [badge]);
    await expect(featured.locator(".match-card-head")).not.toContainText(`Round ${round}`);
    const gameCode = gameCodeFromLink(await featured.getAttribute("href"));
    const pick = roundGames.find((game) => game.gameCode === gameCode);
    expect(pick).toBeTruthy();
    expect(combined(pick)).toBe(most);
    // A played game with the same combined wins can win the tie-breaks only on the gap or an earlier tip-off.
    expect(playedTop.length === 0 || playedTop.every((game) => Math.abs(before.get(game.localTeam.clubCode).won - before.get(game.roadTeam.clubCode).won) >= Math.abs(before.get(pick.localTeam.clubCode).won - before.get(pick.roadTeam.clubCode).won))).toBe(true);
  }

  // The cards stay in tip-off order, as the API lists them.
  const hrefs = await grid.getByRole("link").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(hrefs.map(gameCodeFromLink)).toEqual(games.map((game) => game.gameCode));
});

test("the League table shows each club's move since the previous round, and a dash for a held place", async ({ page }) => {
  const { slug, code } = await liveSeason(page);
  const { rounds } = await get(page, `${code}/phases/RS/standings/race`);
  test.skip(rounds.length < 2, "Fewer than two rounds played");
  const [previous, latest] = rounds.slice(-2);
  const before = new Map(previous.standings.map((entry) => [entry.clubCode, entry]));
  const expected = new Map(
    latest.standings.map((entry) => {
      const earlier = before.get(entry.clubCode);
      // No comparison (a group change) is blank; a held place reads "no change".
      if (!earlier || (earlier.groupName ?? null) !== (entry.groupName ?? null)) return [entry.clubCode, ""];
      const by = earlier.position - entry.position;
      const places = `${Math.abs(by)} place${Math.abs(by) === 1 ? "" : "s"}`;
      return [entry.clubCode, by === 0 ? `no change since Round ${previous.round}` : `${by > 0 ? "up" : "down"} ${places} since Round ${previous.round}`];
    }),
  );

  await page.goto(`/${slug}/home`);
  const table = page.locator("section", { has: page.getByRole("heading", { name: "League table" }) }).getByRole("list");
  await expect(table.getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => table.locator(".text-success, .text-error").count()).toBeGreaterThan(0);
  const rows = await table.getByRole("listitem").evaluateAll((els) =>
    els.map((el) => ({
      code: el.querySelector("a").getAttribute("href").split("/").at(-1).split("-").at(-1).toUpperCase(),
      move: el.querySelector("li > span.w-7 .sr-only")?.textContent ?? "",
    })),
  );
  for (const row of rows) expect(row.move, row.code).toBe(expected.get(row.code) ?? "");
});

test("Latest scores show each game's top scorer and at most one tag", async ({ page }) => {
  const { slug, code } = await liveSeason(page);
  const { games } = await get(page, `${code}/games?status=played&order=desc&limit=10&cards=true`);
  test.skip(games.length === 0, "No results yet");

  await page.goto(`/${slug}/home`);
  const cards = page.locator("section", { has: page.getByRole("heading", { name: "Latest scores" }) }).locator(".result-row");
  await expect(cards.first().locator(".match-card-foot")).toBeVisible({ timeout: 30_000 });
  await expect(cards).toHaveCount(games.length);
  for (const [index, game] of games.entries()) {
    const foot = cards.nth(index).locator(".match-card-foot");
    if (game.gameStatus === "Walkover") {
      await expect(foot).toHaveText("Forfeit");
      continue;
    }
    const { local, road } = game.topScorers ?? {};
    const points = Math.max(local?.points ?? -1, road?.points ?? -1);
    if (points >= 0) await expect(foot.locator(".match-card-scorer .sr-only")).toHaveText(new RegExp(`^Top scorer: .+ [(].+[)], ${points} points$`));
    // One tag says it all ("Upset in OT", "Blowout +25"): it names any overtime and any margin of 20 or more.
    expect(await foot.locator(".match-card-tag").count()).toBeLessThanOrEqual(1);
    const tag = foot.locator(".match-card-tag > [aria-hidden]");
    if (game.overtimes > 0) await expect(tag).toContainText(game.overtimes > 1 ? `${game.overtimes}OT` : "OT");
    const margin = Math.abs(game.localScore - game.roadScore);
    if (margin >= 20) await expect(tag).toContainText(`+${margin}`);
  }
});

// The best record by `recordOf`: wins minus losses with `byNet`, otherwise wins; then fewest losses, then table position.
function bestRecord(standings, recordOf, byNet) {
  const parsed = standings
    .map((entry) => {
      const [won, lost] = (recordOf(entry) ?? "").split("-").map(Number);
      return { entry, won, lost };
    })
    .filter((row) => Number.isInteger(row.won) && Number.isInteger(row.lost) && row.won > 0);
  const score = (row) => (byNet ? row.won - row.lost : row.won);
  return parsed.sort((a, b) => score(b) - score(a) || a.lost - b.lost || a.entry.basic.position - b.entry.basic.position)[0] ?? null;
}

for (const slug of ["2025", "2012"]) {
  test(`the KPI strip names the clutch team and the comeback kings (${slug ?? "current season"})`, async ({ page }) => {
    const season = slug ? { slug, code: `E${slug}` } : await liveSeason(page);
    await page.setViewportSize({ width: 1280, height: HEIGHT });
    const { format } = await get(page, `${season.code}/format`);
    const tables = format.stages.filter((stage) => stage.type === "table");
    // Home's summary table: the regular season, or the latest grouped table stage that has games.
    const phase = tables.some((stage) => stage.plannedGroups > 1) ? (tables.filter((stage) => stage.observed.gamesPlayed > 0).at(-1) ?? tables[0]).code : "RS";
    const { standings } = await get(page, `${season.code}/phases/${phase}/standings`);
    const clutch = bestRecord(standings, (entry) => entry.margins?.pointDifference1To5, true);
    const comeback = bestRecord(standings, (entry) => entry.aheadBehind?.half1Behind, false);
    test.skip(!clutch || !comeback, "No close-game or comeback win yet");

    await page.goto(`/${season.slug}/home`);
    const chips = page.getByTestId("home-kpi-strip").locator(".team-highlight");
    await expect(chips.locator("h3")).toHaveText(["Clutch team", "Comeback wins", "Best offense", "Best defense"], { timeout: 30_000 });
    await expect(chips.nth(0).locator(".team-name")).toContainText(clutch.entry.clubName);
    await expect(chips.nth(0).locator(".team-value")).toHaveText(`${clutch.won}-${clutch.lost}`);
    await expect(chips.nth(1).locator(".team-name")).toContainText(comeback.entry.clubName);
    await expect(chips.nth(1).locator(".team-value")).toHaveText(`${comeback.won}-${comeback.lost}`);
  });
}
