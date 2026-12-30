import { test, expect } from "@playwright/test";

// The player, team and game subroutes check that what they are asked about exists with a narrow read of their own, so these
// hold them to the pages that read the full record. E2025 is a finished season.
const API = "http://localhost:3000/api";

const get = (request, path, season = "E2025") => request.get(`${API}/seasons/${season}/${path}`);
const json = async (request, path, season) => {
  const response = await get(request, path, season);
  expect(response.status(), path).toBe(200);
  return response.json();
};
const expectError = async (request, path, status, code) => {
  const response = await get(request, path);
  expect(response.status(), path).toBe(status);
  expect((await response.json()).error.code, path).toBe(code);
};

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

test("advanced leaders carry the portrait of the player's own page", async ({ request }) => {
  const { entries } = await json(request, "advanced/leaders?metric=per&scope=RS&limit=10");
  const { cards } = await json(request, "advanced/leaders/cards?scope=RS");
  expect(entries).toHaveLength(10);
  expect(entries.some((entry) => entry.imageUrl)).toBe(true);
  for (const { personKey, imageUrl } of [...entries, ...cards.rapm]) {
    expect(imageUrl, personKey).toBe((await json(request, `players/${personKey}`)).player.imageUrl);
  }
  expect((await json(request, "advanced/leaders?metric=per&scope=RS&offset=900")).entries).toEqual([]);
});

test("a player's subroutes answer for a registered player only", async ({ request }) => {
  const routes = ["registrations", "games", "shots?phase=RS", "advanced"];
  // 011981 was traded; 004093 is registered and never played; 000264 is in the season's people but not as a player.
  for (const route of routes) {
    for (const personKey of ["011981", "004093"]) await json(request, `players/${personKey}/${route}`);
    for (const personKey of ["000264", "nobody"]) await expectError(request, `players/${personKey}/${route}`, 404, "PLAYER_NOT_FOUND");
  }
  const { registrations } = await json(request, "players/011981/registrations");
  expect(registrations.map((row) => row.team.clubCode).sort()).toEqual(["OLY", "PAR"]);
  expect(await json(request, "players/004093/advanced")).toMatchObject({ scope: null, scopes: [], rounds: [], onOff: [] });
});

test("a team's subroutes answer for its exact club code only", async ({ request }) => {
  for (const route of ["roster", "coaches", "games", "team-stats?phase=RS", "players-advanced", "advanced", "lineups", "shots?phase=RS"]) {
    await json(request, `teams/OLY/${route}`);
    for (const clubCode of ["ZZZ", "oly"]) await expectError(request, `teams/${clubCode}/${route}`, 404, "TEAM_NOT_FOUND");
  }
});

test("a game's subroutes answer for an existing game only, played or not", async ({ request }) => {
  for (const route of ["", "/box-score", "/team-flow", "/lineups", "/play-by-play", "/shots", "/advanced"]) {
    await json(request, `games/1${route}`);
    await expectError(request, `games/99999${route}`, 404, "GAME_NOT_FOUND");
    await expectError(request, `games/01${route}`, 400, "INVALID_GAME_CODE");
  }
  const { game } = await json(request, "games/1");
  expect(await json(request, "games/1/advanced")).toMatchObject({ available: true, round: game.roundNumber });
  // A game without play-by-play is still a game, and so is one that was never played (2019-20 was cancelled).
  await json(request, "games/1/play-by-play", "E2000");
  expect((await json(request, "games/300", "E2019")).game.played).toBe(false);
  for (const route of ["box-score", "team-flow", "lineups", "play-by-play", "shots"]) await json(request, `games/300/${route}`, "E2019");
  expect(await json(request, "games/300/advanced", "E2019")).toMatchObject({ available: false, teams: [], players: [] });
});

test("the order of the checks decides which error a request gets", async ({ request }) => {
  await expectError(request, "players/000264/games?limit=0", 404, "PLAYER_NOT_FOUND");
  await expectError(request, "players/000264/advanced?scope=bad", 400, "INVALID_SCOPE");
  await expectError(request, "teams/ZZZ/roster?limit=0", 404, "TEAM_NOT_FOUND");
  await expectError(request, "teams/ZZZ/shots?phase=bad", 400, "INVALID_PHASE");
});
