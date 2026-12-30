import { test, expect } from "@playwright/test";

// The league-wide season reads behind Home, Overview, Leaders and the player pages: each answers from one bulk statement, so
// these compare the answers with one another. E2025 is a finished season, E2000 one with players who have no position.
const API = "http://localhost:3000/api";

const get = async (request, path, season = "E2025") => {
  const response = await request.get(`${API}/seasons/${season}/${path}`);
  expect(response.status(), path).toBe(200);
  return response.json();
};
const stats = (request, query, season) => get(request, `season-stats?phase=RS&${query}`, season);

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

test("a stats page gives the league's total whether it is complete, cut off or past the end", async ({ request }) => {
  const league = await stats(request, "limit=500");
  const { total } = league.pagination;
  expect(league.players).toHaveLength(total);
  expect(total).toBeGreaterThan(300);
  for (const [query, count, hasMore] of [
    [`limit=${total}`, total, false],
    [`limit=${total - 1}`, total - 1, true],
    [`limit=3&offset=${total - 2}`, 2, false],
    ["limit=3&offset=500", 0, false],
  ]) {
    const page = await stats(request, query);
    expect(page.players.length, query).toBe(count);
    expect(page.pagination, query).toMatchObject({ hasMore, total });
  }
  expect((await stats(request, "limit=5&personKey=nobody")).pagination).toMatchObject({ hasMore: false, total: 0 });
});

test("each player is listed once with their position, traded or without one", async ({ request }) => {
  const { players } = await stats(request, "limit=500");
  expect(new Set(players.map((player) => player.personKey)).size).toBe(players.length);
  const [traded] = (await stats(request, "limit=5&personKey=011981")).players;
  expect(traded.clubCode.split(";").sort()).toEqual(["OLY", "PAR"]);
  expect(traded.positionName).toBeTruthy();
  expect(players.find((player) => player.personKey === "011981")).toEqual(traded);

  const early = await stats(request, "limit=500", "E2000");
  expect(early.players).toHaveLength(early.pagination.total);
  expect(early.players.some((player) => player.positionName === null)).toBe(true);
});

test("a minimum of games replaces the qualified rule", async ({ request }) => {
  const minGames = await stats(request, "limit=500&minGames=3");
  expect(await stats(request, "limit=500&minGames=3&qualified=true")).toEqual(minGames);
  expect(minGames.players.some((player) => !player.qualified)).toBe(true);
});

test("the leader cards are the first qualified player of each stat's own list", async ({ request }) => {
  // Ten stats, the most one request takes, from all four stats tables.
  const list = ["assists", "doubleDoubles", "effectiveFieldGoalPercentage", "pir", "pointsScored", "steals", "threePointRate",
    "totalRebounds", "tripleDoubles", "turnovers"];
  const { leaders } = await get(request, `season-stats/leaders?phase=RS&mode=perGame&stats=${list}`);
  expect(Object.keys(leaders)).toEqual(list);
  const firsts = await Promise.all(list.map((stat) => stats(request, `mode=perGame&qualified=true&sort=${stat}&order=desc&limit=1`)));
  expect(leaders).toEqual(Object.fromEntries(list.map((stat, index) => [stat, firsts[index].players[0]])));
});

test("season highs are the season's best single games in the records, ties included", async ({ request }) => {
  const { cards } = await get(request, "season-highs");
  const bests = await Promise.all(cards.map(async ({ metric }) =>
    (await get(request, `records/single-games?metric=${metric}`)).bySeason.find((row) => row.seasonCode === "E2025")));
  const parts = ({ personKey, gameCode, scheduledAt, value }) => ({ personKey, gameCode, scheduledAt, value });
  expect(cards.map((card) => parts(card.record))).toEqual(bests.map(parts));
});

test("the form list holds the qualified players, with ranks that follow their averages", async ({ request }) => {
  const [form, single, qualified, { games }] = await Promise.all([
    get(request, "leaders/form?phase=RS&games=5"),
    get(request, "leaders/form?phase=RS&games=1"),
    stats(request, "mode=perGame&qualified=true&limit=500"),
    get(request, "games?phase=RS&status=played&order=desc&limit=1"),
  ]);
  expect(form.lastRound).toBe(games[0].roundNumber);
  const keys = (players) => players.map((player) => player.personKey).sort();
  expect(keys(form.players)).toEqual(keys(qualified.players));
  const points = form.players.map((player) => player.season.pts);
  expect(form.players.map((player) => player.rank.pts.now)).toEqual(points.map((value) => 1 + points.filter((other) => other > value).length));
  // The window changes the recent averages only.
  const steady = (players) => Object.fromEntries(players.map(({ personKey, games: played, season, rank }) => [personKey, { played, season, rank }]));
  expect(steady(single.players)).toEqual(steady(form.players));
  expect(Math.max(...form.players.map((player) => player.recentGames))).toBe(5);
  expect(single.players.every((player) => player.recentGames === 1)).toBe(true);
});

test("recent form averages the latest games played, newest first", async ({ request }) => {
  const [form, single] = await Promise.all([5, 1].map((games) => get(request, `leaders/form?phase=RS&games=${games}`)));
  const [player] = form.players;
  const { games } = await get(request, `players/${player.personKey}/games?limit=100`);
  const points = games.filter((game) => game.phaseCode === "RS" && Number(game.timePlayed) > 0)
    .sort((a, b) => Date.parse(b.scheduledAt) - Date.parse(a.scheduledAt) || b.gameCode - a.gameCode)
    .map((game) => Number(game.points));
  const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  expect(points).toHaveLength(player.games);
  // The player's first games must differ from the latest ones, or games counted from the wrong end would pass.
  expect(points.at(-1)).not.toBe(points[0]);
  expect(average(points.slice(-5))).not.toBe(average(points.slice(0, 5)));
  expect(single.players.find(({ personKey }) => personKey === player.personKey).recent.pts).toBe(points[0]);
  expect(player.recent.pts).toBeCloseTo(average(points.slice(0, 5)), 6);
});

test("players level on form are listed by season points, then person key, and the highlights take the first", async ({ request }) => {
  // In 2012-13 two players share the best three-game rebound average and the same season points.
  const [{ players }, { leaders }] = await Promise.all(["", "&view=highlights"].map((view) =>
    get(request, `leaders/form?phase=RS&games=3${view}`, "E2012")));
  const listed = players.map((player) => player.personKey);
  const sorted = [...players].sort((a, b) => b.season.pts - a.season.pts || (a.personKey < b.personKey ? -1 : 1));
  expect(listed).toEqual(sorted.map((player) => player.personKey));
  const eligible = players.filter((player) => player.recentGames >= 3);
  const best = Math.max(...eligible.map((player) => player.recent.reb));
  const level = eligible.filter((player) => player.recent.reb === best);
  expect(level.map((player) => player.personKey)).toEqual(["003042", "004230"]);
  expect(leaders.reb.personKey).toBe("003042");
});
