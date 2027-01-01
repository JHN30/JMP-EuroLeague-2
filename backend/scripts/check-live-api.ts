import assert from "node:assert/strict";
// Load the router and hub from the same build so they share the SelectionError class.
const built = process.argv.includes("--built");
const { LiveHub, summary }: typeof import("../src/live/hub") =
  built ? require("../dist/live/hub") : require("../src/live/hub");
import { newGame, observe } from "../src/live/state";
import { endpoints, type Endpoint } from "../src/live/model";
import { bodies, team } from "./live-fixtures";
import type { TrackedGame } from "../src/live/collector";
import type { LiveSession } from "../src/live/storage/session";
import { liveCoverage } from "../src/live/coverage";

const key = "E2026:66";
const start = Date.parse("2026-12-23T19:00:00Z");
const header = { TeamA: "A", TeamB: "B", Live: true, GameTime: "10:00", Quarter: "2", ScoreA: 14, ScoreB: 21 };
function fake(restoredFinal: number | null = null) {
  let now = start, reads = 0, restores = 0;
  const fixtures = [{ key, startAt: start, eligible: true, finalAt: null }];
  const levels: string[] = [];
  const session: Pick<LiveSession, "status" | "games" | "snapshot" | "tick" | "close" | "effective" | "results" | "skippedHeaders"> = {
    results: new Map(),
    skippedHeaders: new Set(),
    effective: f => f,
    snapshot: f => session.games.get(f.key),
    games: new Map<string, TrackedGame>(), status: "idle", async close() {},
    async tick(selected, demand) {
      session.status = selected.length ? "active" : "idle";
      for (const fixture of selected) {
        const level = liveCoverage(fixture, demand(), now).level;
        levels.push(level);
        let entry = session.games.get(key);
        if (!entry) {
          const state = newGame(key, now);
          observe(state, { endpoint: "header", at: now, httpStatus: 200, data: header });
          entry = { fixture, state };
          session.games.set(key, entry);
        }
      }
    },
  };
  const hub = new LiveHub(async () => { reads++; return fixtures; }, () => session,
    async () => { restores++;
      return { state: session.games.get(key)?.state ?? newGame(key, now), finalAt: restoredFinal }; }, () => now);
  return { hub, session, levels, fixtures, time: (offset: number) => { now = start + offset; },
    counts: () => [reads, restores] };
}

async function retrySnapshot() {
  const { hub, session, time, fixtures } = fake();
  try {
    fixtures.push({ ...fixtures[0]!, key: "E2026:67" });
    const [first] = await hub.read([key], "full");
    const messages: (number[] | null)[] = [];
    const leave = hub.watch(key, view => messages.push(view?.score ?? null));
    let attempts = 0;
    session.tick = async () => {
      attempts++;
      session.status = "unavailable";
      session.games.clear();
    };
    // The catalog expires during the collector cooldown.
    time(56_000);
    await hub.pulse();
    time(60_000);
    for (const level of ["score", "full"] as const) {
      const [held] = await hub.read([key], level);
      assert.deepEqual([held.score, held.validAt, held.delayed, held.serverTime],
        [first.score, first.validAt, true, start + 60_000]);
    }
    await assert.rejects(hub.read(["E2026:99"], "score"), { status: 404 });
    const batch = await hub.read([key, "E2026:67"], "score");
    assert.deepEqual(batch.map(view => view.score), [first.score, null]);
    assert.equal(attempts, 1);
    const state = newGame(key, start + 66_000);
    session.tick = async () => {
      session.status = "active";
      session.games.set(key, { fixture: fixtures[0]!, state });
    };
    time(66_000);
    const [pending] = await hub.read([key], "score");
    assert.deepEqual([pending.score, pending.validAt, pending.delayed], [first.score, first.validAt, true]);
    time(67_000);
    observe(state, { endpoint: "header", at: start + 67_000, httpStatus: 200, data: { ...header, ScoreA: 13 } });
    const [corrected] = await hub.read([key], "full");
    assert.deepEqual([corrected.score, corrected.delayed], [[13, 21], false]);
    assert.deepEqual(messages.at(-1), corrected.score);
    assert(!messages.includes(null));
    leave();
    fixtures[0]!.eligible = false;
    time(120_001);
    await assert.rejects(hub.read([key], "score"), { status: 404 });
    console.log("Collector cooldown, reconnects, empty recovery and score correction passed.");
  } finally { await hub.close(); }
}

async function lifecycle() {
  const { hub, levels, counts, time, session } = fake();
  try {
    assert.equal(hub.status, "idle");
    assert.deepEqual(counts(), [0, 0]);
    time(-301_000);
    assert.equal((await hub.read([key], "score"))[0].opensAt, start - 300_000);
    await assert.rejects(hub.read(["E2025:66"], "full"));
    assert.deepEqual(levels, []);
    time(0);
    const [[card]] = await Promise.all([hub.read([key], "score"), hub.read([key], "full")]);
    assert.deepEqual(card.score, [14, 21]);
    assert.equal("sources" in summary(card), false);
    assert.equal(levels.at(-1), "full");
    const leave = hub.watch(key, () => {});
    time(46_000);
    assert.equal((await hub.read([key], "score"))[0].delayed, true);
    leave();
    time(105_999);
    await hub.read([key], "score");
    assert.equal(levels.at(-1), "full");
    time(106_000);
    await hub.pulse();
    assert.equal(levels.at(-1), "score");
    time(166_000);
    await hub.pulse();
    assert.equal(session.status, "idle");
    time(7 * 3600_000);
    assert.equal((await hub.read([key], "full"))[0].done, true);
    assert.equal(counts()[1], 1);
    assert.equal(session.status, "idle");
    console.log("Shared demand, delayed scores, grace, idle and retained snapshots passed.");
  } finally { await hub.close(); }
}


// A score stays current for its whole window, however many checks fail in between.
async function freshness(httpStatus: 403 | 429) {
  const { hub, session, time } = fake();
  try {
    await hub.read([key], "score");
    const { state } = session.games.get(key)!;
    const check = async (offset: number, reply?: { httpStatus: number; data?: unknown }) => {
      time(offset);
      if (reply) observe(state, { endpoint: "header", at: start + offset, data: null, ...reply });
      await hub.pulse();
      const [view] = await hub.read([key], "score");
      return view;
    };
    for (const [offset, reply] of [[15_000, { httpStatus: 500 }], [30_000, { httpStatus: 200 }],
      [40_000, { httpStatus: 200, data: { ...header, ScoreA: "bad" } }], [45_000, undefined]] as const) {
      const view = await check(offset, reply);
      assert.equal(view.delayed, false);
      assert.equal(summary(view).serverTime, start + offset);
      assert.deepEqual([view.score, view.validAt], [[14, 21], new Date(start).toISOString()]);
    }
    assert.equal((await check(45_001)).delayed, true);
    const back = await check(50_000, { httpStatus: 200,
      data: { ...header, ScoreA: 17, Quarter: "3", GameTime: "20:58", RemainingPartialTime: "09:02" } });
    assert.deepEqual([back.delayed, back.score], [false, [17, 21]]);
    // A block ends collection, so nothing will confirm even a fresh score again.
    session.tick = async () => { session.status = "halted"; };
    const blocked = summary(await check(51_000, { httpStatus }));
    assert.deepEqual([blocked.status, blocked.delayed, blocked.done], ["halted", true, true]);
    assert.deepEqual([blocked.score, blocked.period, blocked.clock, blocked.validAt], [[17, 21], "Q3", "09:02", back.validAt]);
    console.log(`Failed checks, expiry, recovery and a ${httpStatus} halt passed.`);
  } finally { await hub.close(); }
}

import express from "express";
import { once } from "node:events";
import { liveRouter } from "../src/routes/live";

async function http() {
  const { hub, counts, session, levels, time, fixtures } = fake();
  const app = express();
  let writes = 0;
  app.use((req, res, next) => {
    if (req.get("Test-Backpressure")) {
      const write = res.write.bind(res);
      res.write = ((chunk: string) => {
        writes++;
        write(chunk);
        return false;
      }) as typeof res.write;
    }
    next();
  });
  app.get("/api/health", (_req, res) => { res.json({ status: "ok" }); });
  // The delivery exercise uses the built router and waits for a real heartbeat.
  const router: typeof liveRouter = built ? require("../dist/routes/live").liveRouter : liveRouter;
  app.use("/api/live", router(hub, "https://site.example"));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = "http://127.0.0.1:" + address.port + "/api/live/";
  const get = (path: string, init?: RequestInit) => fetch(base + path, { signal: AbortSignal.timeout(5000), ...init });
  async function rejected(response: Response, status: number) {
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store, no-transform");
    assert.deepEqual(await response.json(), { error: { code: "LIVE_UNAVAILABLE", message: "Live games unavailable" } });
  }
  const path = "games/2026/66";
  const url = path + "/events";
  const card = "games?season=2026&games=66";
  try {
    assert.deepEqual(await (await get("collection")).json(), { status: "idle" });
    for (const target of [card, path, url]) {
      await rejected(await get(target, { headers: { "X-Disable-Live": "1" } }), 403);
    }
    assert.deepEqual(counts(), [0, 0]);
    assert.deepEqual(levels, []);
    for (const invalid of [card + ",66", card + "&extra=1", card + "&games=2",
      card + ",2,3,4,5,6,7,8,9,10,11", path + "?full=1", "games/U2026/66", path + ",67/events"]) {
      await rejected(await get(invalid), 400);
    }
    assert.equal((await get(path, { method: "HEAD" })).status, 405);
    await rejected(await get(url, { headers: { Origin: "https://elsewhere.example" } }), 403);
    assert.deepEqual(counts(), [0, 0]);
    await rejected(await get("games/2026/67"), 404);
    assert.deepEqual(levels, []);
    time(-301_000);
    const early = await get(url);
    assert.match(await early.text(), /event: snapshot/);
    assert.deepEqual(levels, []);
    time(0);
    const response = await get(card);
    assert.equal(response.headers.get("cache-control"), "no-store, no-transform");
    const score = (await response.json()).games[0];
    assert.equal(score.key, key);
    assert.equal(score.serverTime, start);
    assert.equal(score.elapsed, header.GameTime);
    assert.equal(score.data, undefined);
    assert.equal(levels.at(-1), "score");
    const detail = await get(path);
    assert.equal(detail.headers.get("cache-control"), "no-store, no-transform");
    assert.deepEqual((await detail.json()).data.header.score, [14, 21]);
    const started = performance.now();

    const connect = async (id: string) => {
      const events = await get(url, { headers: { "Last-Event-ID": id }, signal: AbortSignal.timeout(25_000) });
      assert.equal(events.headers.get("cache-control"), "no-store, no-transform");
      assert.equal(events.headers.get("x-accel-buffering"), "no");
      assert.match(events.headers.get("content-type")!, /event-stream/);
      const reader = events.body!.pipeThrough(new TextDecoderStream()).getReader();
      const receive = async (name: string) => {
        let text = "";
        while (!text.includes("\n\n")) {
          const chunk = await reader.read();
          assert(!chunk.done);
          text += chunk.value;
        }
        if (built) console.log(name, Math.round(performance.now() - started), "ms", Buffer.byteLength(text), "bytes");
        if (name === "ping") {
          assert.equal(text, ": ping\n\n");
          return;
        }
        assert(text.includes("event: " + name + "\n"));
        return JSON.parse(text.split("data: ")[1].split("\n")[0]);
      };
      return { reader, receive };
    };
    time(10_000);
    const first = await connect("9999");
    const initial = await first.receive("snapshot");
    assert.equal(initial.from, 0);
    assert.equal(initial.game.serverTime - Date.parse(initial.game.validAt), 10_000);
    const state = session.games.get(key)!.state;
    time(15_000);
    observe(state, { at: start + 15_000, endpoint: "header", httpStatus: 200, data: { ...header, ScoreA: 17 } });
    await hub.pulse();
    const update = await first.receive("update");
    assert.equal(update.from, initial.game.revision);
    assert.equal(update.game.serverTime, start + 15_000);
    assert.deepEqual(update.game.score, [17, 21]);
    if (built) await first.receive("ping");
    const second = await connect(String(initial.game.revision));
    const fresh = await second.receive("snapshot");
    assert.equal(fresh.from, 0);
    assert.deepEqual(fresh.game.score, [17, 21]);
    await first.reader.cancel();
    await second.reader.cancel();
    await new Promise(resolve => setTimeout(resolve, 60));
    time(75_000);
    await hub.pulse();
    assert.equal(session.status, "idle");
    const slow = await get(url, { headers: { "Test-Backpressure": "1" } });
    const blocked = slow.body!.getReader();
    await blocked.read();
    observe(state, { at: start + 75_000, endpoint: "header", httpStatus: 200, data: header });
    await hub.pulse();
    await blocked.read().then(chunk => assert(chunk.done), () => {});
    assert.equal(writes, 1);
    session.effective = f => ({ ...f, startAt: start + 3600_000 });
    const moved = await (await get(card)).json();
    assert(moved.games[0].scheduled);
    assert.equal(moved.games[0].score, null);
    session.effective = f => ({ ...f, eligible: false });
    assert((await (await get(card)).json()).games[0].done);
    // Saturate the ten-game selection budget with one batched read, then release it.
    time(150_000);
    session.effective = f => f;
    const codes = Array.from({ length: 10 }, (_, i) => 67 + i);
    fixtures.push(...codes.map(n => ({ ...fixtures[0], key: "E2026:" + n })));
    assert.equal((await get(card + "," + codes.slice(0, 9).join(","))).status, 200);
    await rejected(await get("games/2026/76"), 429);
    time(210_000);
    await hub.pulse();
    assert.equal((await get("games/2026/76")).status, 200);
    await hub.close();
    await rejected(await get(path), 503);
    assert.deepEqual(await (await get("../health")).json(), { status: "ok" });
    console.log("Loopback live API validation, passive status, uncached snapshots, revisions and disconnects passed.");
  } finally {
    await hub.close();
    server.closeAllConnections();
    server.close();
  }
}
// Upstream replies late in a game: 560 plays, 150 shots and 24 players.
function lateGame() {
  const players = Array.from({ length: 24 }, (_, i) => ({
    Player_ID: "P0" + (12000 + i), Player: `SURNAME ${i}, FIRSTNAME`, CODETEAM: i < 12 ? "AAA" : "BBB",
  }));
  const plays = Array.from({ length: 560 }, (_, i) => ({
    NUMBEROFPLAY: i + 1, PLAYTYPE: ["2FGM", "D", "3FGA", "AS"][i % 4], MINUTE: Math.floor(i / 14) + 1,
    MARKERTIME: `0${9 - Math.floor(i % 140 / 14)}:${10 + i % 14 * 3}`, PLAYER: players[i % 24].Player,
    PLAYER_ID: players[i % 24].Player_ID, CODETEAM: players[i % 24].CODETEAM,
    PLAYINFO: `Two Pointer (${i % 9}/${i % 9 + 4} - ${i % 30} pt)`,
    ...(i % 4 ? {} : { POINTS_A: Math.floor(i / 8), POINTS_B: Math.floor(i / 9) }),
  }));
  return {
    header: { ...header, TeamA: "First Club Madrid", TeamB: "Second Club Athens", CodeTeamA: "AAA", CodeTeamB: "BBB",
      Stadium: "City Sports Arena", Quarter: "4", GameTime: "38:45", RemainingPartialTime: "01:15", ScoreA: 69, ScoreB: 62,
      CoachA: "COACH, FIRST", CoachB: "COACH, SECOND", Referee1: "REFEREE, ONE", Referee2: "REFEREE, TWO" },
    boxscore: { Stats: [0, 12].map(from => ({ Team: "Club", totr: team.totr, PlayersStats: players.slice(from, from + 12)
      .map((p, i) => ({ ...team.totr, ...p, Dorsal: i, Minutes: "21:35", IsStarter: i < 5 ? 1 : 0, Points: i, Plusminus: i - 6 })) })),
    ByQuarter: [0, 1].map(() => ({ Quarter1: 20, Quarter2: 15, Quarter3: 18, Quarter4: 12 })) },
    playbyplay: { Live: true, ActualQuarter: 4, CodeTeamA: "AAA", CodeTeamB: "BBB", FirstQuarter: plays.slice(0, 140),
      SecondQuarter: plays.slice(140, 280), ThirdQuarter: plays.slice(280, 420), ForthQuarter: plays.slice(420) },
    points: { Rows: Array.from({ length: 150 }, (_, i) => ({ NUM_ANOT: i * 3, ID_ACTION: "2FGA", TEAM: players[i % 24].CODETEAM,
      PLAYER: players[i % 24].Player, COORD_X: i * 7 - 500, COORD_Y: i * 5, MINUTE: Math.floor(i / 4) + 1, CONSOLE: "04:12", POINTS: 0 })) },
    evolution: { MinutesList: Array.from({ length: 39 }, (_, i) => i), PointsList: [2, 1].map(n => Array.from({ length: 39 }, (_, i) => i * n)) },
    comparison: bodies.comparison,
    shootinggraphic: bodies.shootinggraphic,
  };
}

// An update leaves out the feeds a connection already has. Rebuild each game as the page does.
async function changedFeeds() {
  const { hub, session, time } = fake();
  const router: typeof liveRouter = built ? require("../dist/routes/live").liveRouter : liveRouter;
  const server = express().use("/api/live", router(hub, "https://site.example")).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/api/live/games/2026/66`;
  const late = lateGame();
  let at = 100 * 60_000;
  time(at);
  await hub.read([key], "full");
  const { state } = session.games.get(key)!;
  const reply = (replies: object) => {
    time(at += 15_000);
    for (const [name, data] of Object.entries(replies)) {
      const endpoint = name as Endpoint;
      observe(state, { endpoint, at: start + at, httpStatus: 200, data });
      assert.equal(state.sources[endpoint].status, "ok", name);
    }
    return hub.pulse();
  };
  const complete = async () => JSON.parse(JSON.stringify((await hub.read([key], "full"))[0]));
  const open = async () => {
    const events = await fetch(url + "/events", { signal: AbortSignal.timeout(20_000) });
    const reader = events.body!.pipeThrough(new TextDecoderStream()).getReader();
    let text = "", revision = 0, data: Record<string, unknown> = {};
    return async () => {
      while (!text.includes("\n\n")) {
        const chunk = await reader.read();
        assert(!chunk.done);
        text += chunk.value;
      }
      const end = text.indexOf("\n\n") + 2;
      const message = text.slice(0, end);
      text = text.slice(end);
      assert(message.includes(`event: ${revision ? "update" : "snapshot"}\n`));
      const { from, game } = JSON.parse(message.split("data: ")[1]);
      assert.equal(from, revision);
      revision = game.revision;
      data = Object.fromEntries(Object.entries({ ...data, ...game.data }).filter(([, feed]) => feed !== null));
      return { sent: game.data, game: { ...game, data }, bytes: Buffer.byteLength(message) };
    };
  };
  try {
    // Fill the check history, which every event carries.
    for (let i = 0; i < 30; i++) await reply(late);
    const first = await open();
    const snapshot = await first();
    assert.deepEqual(Object.keys(snapshot.sent).sort(), [...endpoints].sort());
    assert.deepEqual(snapshot.game, await complete());
    assert.deepEqual(await (await fetch(url)).json(), await complete());
    // Send one check to every connection and compare what it carried with the feeds that changed.
    const readers = [first];
    const check = async (replies: object, ...feeds: Endpoint[]) => {
      await reply(replies);
      const updates = await Promise.all(readers.map(read => read()));
      for (const { sent, game } of updates) {
        assert.deepEqual(Object.keys(sent).sort(), feeds.sort());
        assert.deepEqual(game, await complete());
      }
      return updates[0];
    };
    const same = await check(late);
    assert(same.bytes < 20_000, `${same.bytes} bytes without a change`);
    late.playbyplay.ForthQuarter.push({ ...late.playbyplay.ForthQuarter[0], NUMBEROFPLAY: 561 });
    const plays = await check(late, "playbyplay");
    late.boxscore.Stats[0].PlayersStats[0].Points = 9;
    await check(late, "boxscore");
    // The second connection reads its snapshot just before the shots change. Only it still lacks them afterwards.
    const read = hub.read.bind(hub);
    hub.read = async (...args) => {
      const views = await read(...args);
      hub.read = read;
      late.points.Rows[0].POINTS = 2;
      await reply(late);
      return views;
    };
    const second = await open();
    assert.equal((await second()).game.data.points[0].points, 0);
    assert.deepEqual(Object.keys((await first()).sent), ["points"]);
    await reply(late);
    const [current, behind] = [await first(), await second()];
    assert.deepEqual([current.sent, Object.keys(behind.sent)], [{}, ["points"]]);
    assert.deepEqual(behind.game, await complete());
    assert.deepEqual(current.game, behind.game);
    readers.push(second);
    // Plays move on before the Header does. Each arrives alone and leaves the other as it was.
    Object.assign(late.header, { Quarter: "OT", GameTime: "44:00", RemainingPartialTime: "00:10" });
    await check(late, "header");
    late.playbyplay.ActualQuarter = 6;
    assert.equal((await check({ playbyplay: late.playbyplay }, "playbyplay")).game.data.header.period, "OT1");
    await check({ header: late.header });
    // A reload from storage can drop a feed.
    delete state.data.evolution;
    state.revision++;
    const removed = await check({}, "evolution");
    assert.equal(removed.sent.evolution, null);
    assert(!("evolution" in removed.game.data));
    await check({ header: late.header });
    await check(late, "evolution");
    console.log("Updates carry only changed feeds and rebuild the whole late game.",
      { snapshot: snapshot.bytes, unchanged: same.bytes, plays: plays.bytes });
  } finally {
    await hub.close();
    server.closeAllConnections();
    server.close();
  }
}
async function lateFinal() {
  const limit = 6 * 3600_000;
  const finalAt = start + limit - 60_000;
  for (const restart of [false, true]) {
    const { hub, session, time, levels } = fake(restart ? finalAt : null);
    try {
      let ended = false;
      if (!restart) {
        time(limit - 60_000);
        await hub.read([key], "full");
        hub.watch(key, view => { ended = !view || view.done; });
        const entry = session.games.get(key)!;
        entry.fixture = { ...entry.fixture, finalAt };
        observe(entry.state, { endpoint: "header", httpStatus: 200, at: finalAt,
          data: { ...header, Live: false, GameTime: "40:00" } });
        await hub.pulse();
      }
      time(limit);
      assert.equal((await hub.read([key], "full"))[0].done, false);
      assert.equal(levels.at(-1), "full");
      assert(!ended);
      time(limit + 540_000);
      await hub.pulse();
      if (!restart) assert(ended);
      assert((await hub.read([key], "full"))[0].done);
      if (!restart) {
        time(limit + 24 * 3600_000 + 540_000);
        const before = levels.length;
        const [saved] = await hub.read([key], "score");
        assert.deepEqual([saved.phase, saved.done, saved.score], ["final", true, [14, 21]]);
        assert.equal(levels.length, before, "Reading yesterday's score must not wake the collector");
      }
    } finally { await hub.close(); }
  }
  console.log("Late final correction window on stream, reconnect and restart passed.");
}

async function restoredScore() {
  const { hub, session, fixtures } = fake();
  const state = newGame(key, start);
  observe(state, { endpoint: "header", at: start, httpStatus: 200, data: header });
  state.sources.header.validAt = null;
  session.games.set(key, { state, fixture: fixtures[0] });
  try {
    const [card] = await hub.read([key], "score");
    assert.equal(card.validAt, new Date(start).toISOString());
    assert.equal(card.delayed, true, "A recent stored change is not a fresh Header check");
    assert.equal(card.done, false);
  } finally { await hub.close(); }
}

async function savedFinal() {
  const finalAt = start + 2 * 3600_000;
  const { hub, session, levels, time } = fake(finalAt);
  const state = newGame(key, start);
  observe(state, { endpoint: "header", httpStatus: 200, at: finalAt,
    data: { ...header, Live: false, GameTime: "40:00", ScoreA: 80, ScoreB: 75 } });
  // Older rows have only the first final. Newer rows remember the last Header change too.
  state.sources.header.validAt = null;
  state.sources.header.changedAt = null;
  session.games.set(key, { state, fixture: { key, startAt: start, finalAt, eligible: true } });
  time(28 * 3600_000);
  try {
    const [card] = await hub.read([key], "score");
    const [detail] = await hub.read([key], "full");
    for (const view of [summary(card), detail]) {
      assert.equal(view.finalAt, finalAt);
      assert.equal(view.validAt, null);
      assert.deepEqual(view.score, [80, 75]);
    }
    const correctedAt = new Date(finalAt + 240_000).toISOString();
    state.sources.header.changedAt = correctedAt;
    const [corrected] = await hub.read([key], "score");
    assert.equal(summary(corrected).validAt, correctedAt);
    assert.equal(corrected.finalAt, finalAt);
    assert.equal((await hub.read([key], "full"))[0].validAt, correctedAt);
    assert.deepEqual(levels, []);
  } finally { await hub.close(); }
}

void lifecycle().then(retrySnapshot).then(restoredScore).then(savedFinal).then(() => freshness(403)).then(() => freshness(429)).then(http).then(changedFeeds).then(lateFinal);
