import { once } from "node:events";
import { createRequire } from "node:module";
import process from "node:process";
import { mock } from "node:test";
import { test, expect } from "@playwright/test";

// Exercise the real Home route, format registry and response cache with controlled warehouse rows.
// Each season gets its own cold address in this worker. No connection to a database is needed.
const backend = createRequire(new URL("../../backend/package.json", import.meta.url));

test.beforeAll(() => {
  const settings = {
    PORT: "3000", DB_TARGET: "local", LOCAL_DB_URL: "postgres://127.0.0.1:1/unused", FRONTEND_URL: "http://localhost:5173",
  };
  const previous = Object.keys(settings).map((key) => [key, process.env[key]]);
  Object.assign(process.env, settings);
  try {
    backend("./src/response-cache.ts");
    backend("./src/routes/seasons.ts");
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test.afterEach(() => mock.restoreAll());

for (const year of ["2026", "2012"]) {
  test(`a cold ${year} Home fill shares one read and respects Top 16 eligibility`, async () => {
    const express = backend("express");
    const { responseCache } = backend("./src/response-cache.ts");
    const { seasonRouter } = backend("./src/routes/seasons.ts");
    const catalog = backend("./src/db/season-catalog.ts");
    const games = backend("./src/db/season-games.ts");
    const format = backend("./src/db/season-format.ts");
    const standings = backend("./src/db/season-standings.ts");
    const form = backend("./src/db/season-form.ts");
    const records = backend("./src/db/season-records.ts");

    // Hold the first lookup until all three requests have reached the cache.
    const gate = Promise.withResolvers();
    const lookup = mock.method(catalog, "getSeason", async (seasonCode) => {
      await gate.promise;
      return { seasonCode };
    });
    // Both seasons have identical TS rows. Only 2012 actually held the stage.
    mock.method(catalog, "getPhases", async () => [{ code: "RS" }, { code: "TS" }]);
    const rounds = mock.method(catalog, "getRounds", async () => [{ number: 1 }, { number: 2 }]);
    const { seasonFormat } = backend("./src/db/season-format-registry.ts");
    mock.method(format, "getSeasonFormat", async (code) => ({
      stages: seasonFormat(code).stages.map((stage) => ({ ...stage, observed: { gamesPlayed: 1 } })),
    }));
    mock.method(standings, "getLatestStandingsRound", async () => null);
    mock.method(games, "getLeagueTeamStats", async (_, phaseCode) => ({ phaseCode, teams: [] }));
    // Enough data to cross the response cache's gzip threshold.
    mock.method(games, "getPhaseResults", async () => Array.from({ length: 800 }, () => ({ clubCode: "OLY", games: [] })));
    mock.method(games, "getGames", async (_season, _limit, _offset, status) => ({
      items: [{ phaseCode: "TS", roundNumber: status === "played" ? 1 : 2, played: status === "played" }],
      total: 1, hasMore: false,
    }));
    const highs = mock.method(records, "getSeasonHighs", async () => ({ cards: [] }));
    const players = mock.method(form, "getPlayerForm", async () => ({ players: [] }));

    let arrived = 0;
    const app = express();
    app.use("/api/seasons", (req, res, next) => {
      arrived++;
      next();
    }, responseCache, seasonRouter);
    const server = app.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const url = `http://127.0.0.1:${server.address().port}/api/seasons/${year}/home`;
      const read = (encoding) => fetch(url, { headers: { "Accept-Encoding": encoding } });
      const first = read("gzip");
      await expect.poll(() => lookup.mock.callCount()).toBe(1);
      const pending = Promise.all([first, read("identity"), read("gzip")]);
      await expect.poll(() => arrived).toBe(3);
      gate.resolve();
      const responses = await pending;
      expect(lookup.mock.callCount()).toBe(1);
      expect(responses.map((r) => r.status)).toEqual([200, 200, 200]);
      expect(responses.map((r) => r.headers.get("x-cache"))).toEqual(["MISS", "HIT", "HIT"]);
      expect(responses.map((r) => r.headers.get("content-encoding"))).toEqual(["gzip", null, "gzip"]);
      const bodies = await Promise.all(responses.map((r) => r.text()));
      expect(new Set(bodies).size).toBe(1);
      const home = JSON.parse(bodies[0]);
      if (year === "2026") {
        expect(home.teamStats.phaseCode).toBe("RS");
        expect(home).toMatchObject({ upcomingRound: null, roundHighs: null, rounds: [], form: [] });
        for (const read of [rounds, highs, players]) expect(read.mock.callCount()).toBe(0);
      } else {
        expect(home.teamStats.phaseCode).toBe("TS");
        expect(home.upcomingRound).toMatchObject({ phaseCode: "TS", roundNumber: 2 });
        expect(home.roundHighs).toMatchObject({ phaseCode: "TS", roundNumber: 1 });
        expect(home.rounds.map((row) => row.phaseCode)).toEqual(["TS"]);
        expect(home.form.map((row) => row.phaseCode)).toEqual(["TS", "RS"]);
      }
    } finally {
      gate.resolve();
      server.close();
    }
  });
}
