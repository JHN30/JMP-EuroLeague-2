import { test, expect } from "@playwright/test";
import { SHOT_ZONES, shotZone } from "../src/lib/shotZones.js";

// The player Shooting tab picks whom to compare with from /shots/summary, which counts in SQL what the courts work out from
// /shots with shotZones.js. The two must never disagree.
const API = "http://localhost:3000/api/seasons";

async function json(page, path) {
  const response = await page.request.get(`${API}${path}`);
  expect(response.status(), path).toBe(200);
  return response.json();
}

// What the summary should say, from the raw shots.
function summarize({ players, shots }) {
  const rows = new Map(players.map((player) => [player.personCode, { ...player, attempts: 0, zones: SHOT_ZONES.map(() => 0) }]));
  for (const [coordX, coordY, actionCode, , , personCode] of shots) {
    const row = rows.get(personCode);
    if (!row) continue;
    row.attempts += 1;
    const zone = shotZone({ coordX, coordY, actionCode });
    if (zone) row.zones[SHOT_ZONES.indexOf(zone)] += 1;
  }
  return Object.fromEntries(rows);
}

const byCode = (players) => Object.fromEntries(players.map((player) => [player.personCode, player]));
const total = (numbers) => numbers.reduce((sum, number) => sum + number, 0);

test("the shot summary counts each shooter's attempts and zones exactly as the raw shots do", async ({ page }) => {
  for (const position of ["", "&position=Guard", "&position=Forward", "&position=Center"]) {
    const [raw, summary] = await Promise.all([json(page, `/E2025/shots?phase=RS${position}`), json(page, `/E2025/shots/summary?phase=RS${position}`)]);
    expect(summary.players.length, position).toBeGreaterThan(20);
    expect(byCode(summary.players), position).toEqual(summarize(raw));
    if (position) continue;
    // Shots without a location are attempts in no zone, and the season has some.
    const unlocated = raw.shots.filter(([x, y]) => x === null || y === null || (x === -1 && y === -1)).length;
    expect(unlocated).toBeGreaterThan(0);
    expect(total(summary.players.map((player) => player.attempts - total(player.zones)))).toBe(unlocated);
  }
});

test("the shot summary puts a shot on the restricted area's edge where the courts do", async ({ page }) => {
  // (35, 120) is 125 cm out, but rounds to a hair more, so the courts draw it in the paint. This season has such shots.
  const [raw, summary] = await Promise.all([json(page, "/E2007/shots?phase=RS"), json(page, "/E2007/shots/summary?phase=RS")]);
  const onEdge = raw.shots.filter(([x, y, action]) => action.startsWith("2") && Math.abs(x) === 35 && y === 120);
  expect(onEdge.length).toBeGreaterThan(0);
  expect(byCode(summary.players)).toEqual(summarize(raw));
});

test("a player traded during the phase is one shooter, with both clubs' games and his latest club", async ({ page }) => {
  // Saben Lee went from Olympiacos (OLY) to Anadolu Efes (club code IST, TV code EFS).
  const [{ shots }, log, summary] = await Promise.all([
    json(page, "/E2025/players/013389/shots?phase=RS"),
    json(page, "/E2025/players/013389/games?limit=100"),
    json(page, "/E2025/shots/summary?phase=RS"),
  ]);
  expect([...new Set(shots.map((shot) => shot.clubCode))].sort()).toEqual(["IST", "OLY"]);
  const rows = summary.players.filter((player) => player.personCode === "013389");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ club: "EFS", attempts: shots.length, games: log.games.filter((game) => game.phaseCode === "RS").length });
});

test("the shot summary refuses what /shots refuses, is empty without shots, and is cached", async ({ page }) => {
  for (const [query, code] of [
    ["", "INVALID_PHASE"],
    ["?phase=XX", "INVALID_PHASE"],
    ["?phase=RS&position=Coach", "INVALID_POSITION_FILTER"],
    ["?phase=RS&limit=5", "INVALID_QUERY"],
    ["?phase=RS&phase=RS", "INVALID_QUERY"],
  ]) {
    for (const route of ["shots", "shots/summary"]) {
      const response = await page.request.get(`${API}/E2025/${route}${query}`);
      expect(response.status(), `${route}${query}`).toBe(400);
      expect((await response.json()).error.code, `${route}${query}`).toBe(code);
    }
  }
  // A phase the season's format does not have, and a season that is not supported, answer as /shots does.
  for (const path of ["E2025/shots?phase=TS", "E1990/shots?phase=RS"]) {
    const [raw, summary] = await Promise.all([path, path.replace("/shots", "/shots/summary")].map((address) => page.request.get(`${API}/${address}`)));
    expect(raw.ok(), path).toBe(false);
    expect(summary.status(), path).toBe(raw.status());
    expect(await summary.json(), path).toEqual(await raw.json());
  }
  // No shots were recorded before the 2007 season.
  expect(await json(page, "/E2006/shots/summary?phase=RS")).toEqual({ players: [] });

  await json(page, "/E2025/shots/summary?phase=RS&position=Guard");
  const repeat = await page.request.get(`${API}/E2025/shots/summary?position=Guard&phase=RS`);
  expect(repeat.headers()["x-cache"]).toBe("HIT");
});
