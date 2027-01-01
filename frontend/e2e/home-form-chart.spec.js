import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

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
  await expect(featured.locator(".round-value")).toHaveText(String(Number(pir.value)));
  await expect(featured).toHaveAttribute("href", new RegExp(`${pir.gameCode}[?]tab=box-score$`));
  const values = await review.locator(".round-value").allTextContents();
  expect(values).toEqual(["pir", "pointsScored", "totalRebounds", "assists"].map((metric) => String(Number(byMetric.get(metric).value))));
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

for (const slug of ["2025"]) {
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
