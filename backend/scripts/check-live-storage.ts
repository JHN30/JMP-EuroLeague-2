import assert from "node:assert/strict";
import { newGame, observe } from "../src/live/state";
import { rowsOf, diffRows, isEmpty, TABLES } from "../src/live/storage/rows";
import { dataFromRows, type StoredRows } from "../src/live/storage/restore";

const start = Date.parse("2026-12-22T20:00:00Z");
const key = "E2026:66";
const game = newGame(key, start);
const header = { TeamA: "Home", TeamB: "Away", Live: true, GameTime: "14:32", Quarter: "2", ScoreA: 27, ScoreB: 24 };
const plays = { ActualQuarter: 2, Live: true, SecondQuarter: [{ PLAYTYPE: "2FGM", NUMBEROFPLAY: 2 }] };
observe(game, { at: start, endpoint: "header", httpStatus: 200, data: header });
observe(game, { at: start, endpoint: "playbyplay", httpStatus: 200, data: plays });
const snapshot = rowsOf(game);
const rows = Object.fromEntries(TABLES.map(t => [t, [...snapshot[t].values()]])) as StoredRows;
rows.games[0].updated_at = new Date(start);
assert.deepEqual(dataFromRows(rows), game.data);
assert.deepEqual(game.data.header?.timeouts, [null, null]);
const alternate = newGame(key, start);
observe(alternate, { at: start, endpoint: "header", httpStatus: 200, data: { ...header, TimeoutsA: "0", TimeoutsB: -1 } });
const withTimeouts = rowsOf(alternate);
const timeoutRows = Object.fromEntries(TABLES.map(t => [t, [...withTimeouts[t].values()]])) as StoredRows;
timeoutRows.games[0].updated_at = new Date(start);
assert.deepEqual(dataFromRows(timeoutRows).header?.timeouts, [0, null]);
const corrected = structuredClone(game);
corrected.data.playbyplay!.plays = [];
const original = rowsOf(game);
assert(isEmpty(diffRows(original, rowsOf(game))));
assert.equal(diffRows(original, rowsOf(corrected)).plays.remove.length, 1);
console.log("Live schema round trip and correction diff passed.");

import { checkDemand } from "./live-demand";
import { Pool } from "pg";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { LiveSession } from "../src/live/storage/session";
import { LiveHub } from "../src/live/hub";
import { restore, RETENTION, save, type LivePool } from "../src/live/storage/postgres";
import { type ViewerDemand } from "../src/live/coverage";

function memoryPool() {
  // Keep just the games row in memory, exercising the real session, diff and restore.
  const games: StoredRows["games"] = [];
  const stats = { writes: 0, queries: 0, failWrites: false };
  const query = async (sql: string | { text: string; values: unknown[] }, params?: unknown[]) => {
    stats.queries++;
    if (typeof sql !== "string") {
      const columns = /^insert into "live"\."games" \(([^)]+)\)/.exec(sql.text);
      assert(columns, "unexpected detail write");
      if (stats.failWrites) throw Error("Game write unavailable");
      games[0] = Object.fromEntries([...columns[1].matchAll(/"(\w+)"/g)].map((m, i) => [m[1], sql.values[i]]));
      stats.writes++;
    } else if (sql.startsWith("select * from")) {
      assert(sql.startsWith('select * from live."games"'), "unexpected detail read");
      return { rows: games.filter(row => row.season === params?.[0] && row.game === params?.[1]) };
    }
    return { rowCount: 1, rows: [] };
  };
  const pool = { query, connect: async () => ({ query, on() {}, off() {}, release() {} }) } as unknown as LivePool;
  return { pool, games, stats };
}

async function scoreOnlyFinal() {
  const { pool, games, stats } = memoryPool();
  let now = start;
  let current = header;
  const calls: string[] = [];
  const open = () => new LiveSession(pool, "E2026", async input => {
    if (String(input).includes("/games")) return Response.json({ data: [{ gameCode: 66, utcDate: new Date(start).toISOString() }] });
    calls.push(new URL(String(input)).pathname);
    return Response.json(current);
  }, () => now);
  const fixtures = [{ key, startAt: start, eligible: true, finalAt: null }];
  const cards = (): ViewerDemand[] => [{ key, level: "score", endedAt: null }];
  let session = open();
  const tick = () => session.tick(fixtures, cards);
  try {
    await tick();
    assert.equal(stats.writes, 0);
    now += 15_000;
    current = { ...header, Live: false, GameTime: "40:00", ScoreA: 81, ScoreB: 78 };
    await tick();
    assert.equal(stats.writes, 1);
    assert.deepEqual(games[0].data_endpoints, ["header"]);
    const firstFinal = now;
    await session.close();
    session = open();
    now += 60_000;
    await tick();
    assert.equal(calls.length, 2);
    now += 60_000;
    await tick(); // Same final at +2 minutes. Only the next check moves.
    const repeated = await restore(pool, key, false, now);
    assert.equal(repeated?.state.sources.header.changedAt, new Date(firstFinal).toISOString());
    now += 120_000;
    current = { ...current, ScoreA: 80 };
    await tick();
    assert.equal(games[0].home_score, 80);
    assert.equal(games[0].final_since, new Date(firstFinal).toISOString());
    const correctedAt = now;
    for (const detail of [false, true]) {
      const saved = await restore(pool, key, detail, now + 86400_000);
      assert.deepEqual(saved?.state.data.header?.score, [80, 78]);
      assert.equal(saved?.lifecycle.finalSince, firstFinal);
      assert.equal(saved?.state.sources.header.changedAt, new Date(correctedAt).toISOString());
      assert.equal(saved?.state.sources.header.validAt, null);
      assert.equal(saved?.state.sources.header.nextCheckAt, new Date(now + 120_000).toISOString());
    }
    now += 120_000;
    current = { ...current, ScoreB: 80 };
    await tick();
    assert.equal(games[0].final_since, null);
    assert.equal(games[0].phase, "in-progress");
    assert.equal((await restore(pool, key, false, now))?.state.sources.header.changedAt, new Date(now).toISOString());
    const before = stats.writes;
    now += 15_000;
    await tick();
    assert.equal(stats.writes, before, "An unchanged in-progress Header must not trigger a write");
    now += 15_000;
    current = { ...current, GameTime: "45:00", ScoreB: 83 };
    await tick();
    const final = now;
    now += 600_000;
    await tick();
    assert.equal(session.status, "idle");
    const idle = stats.queries;
    now += 24 * 3600_000;
    await tick();
    assert.equal(stats.queries, idle);
    assert.equal(calls.length, 7);
    assert(calls.every(path => path.includes("Header")));
    const saved = await restore(pool, key, false, now);
    assert.equal(saved?.lifecycle.finalSince, final);
    assert.equal(saved?.state.phase, "final");
    assert.deepEqual(saved?.state.data.header?.score, [80, 83]);
    console.log("Score-only final, restart, corrections and next-day restore passed.");
  } finally {
    await session.close();
  }
}

async function failedFinalWrite(outcome: "stale" | "overtime" | "mixed") {
  const { pool, games, stats } = memoryPool();
  const at = (minute: number) => start + minute * 60_000;
  let now = at(120), polls = 0, otherPolls = 0;
  const otherKey = "E2026:67";
  const fixtures = [key, otherKey].map((key, index) => ({ key, startAt: at(index * 60), eligible: true, finalAt: null }));
  const hub = new LiveHub(async () => fixtures, season => new LiveSession(pool, season, async input => {
    if (String(input).includes("/games")) return Response.json({ data: [{ gameCode: 66, utcDate: new Date(start).toISOString() }] });
    if (new URL(String(input)).searchParams.get("gamecode") === "67") {
      otherPolls++;
      return Response.json(header);
    }
    polls++;
    if (outcome === "overtime" && now >= at(130)) return new Response(null, { status: 503 });
    return Response.json({ ...header, Live: false, GameTime: "40:00", ScoreA: now === at(120) ? 85 : 84, ScoreB: 82 });
  }, () => now), async (id, detail, time) => {
    const saved = await restore(pool, id, detail, time);
    return saved ? { state: saved.state, finalAt: saved.lifecycle.finalSince } : undefined;
  }, () => now);
  const read = async (minute: number, level: "score" | "full" = "score") => {
    now = at(minute);
    return (await hub.read([key], level))[0];
  };
  try {
    assert.deepEqual((await read(120)).score, [85, 82]);
    stats.failWrites = true;
    for (let minute = 122; minute < (outcome === "mixed" ? 129 : 130); minute++) {
      // A later write to stats alone is not a newer observation of the score.
      if (minute === 123) games[0].updated_at = new Date(at(123));
      assert.deepEqual((await read(minute)).score, [84, 82]);
    }
    assert.equal(games[0].home_score, 85);
    stats.failWrites = false;
    if (outcome === "mixed") {
      now = at(129);
      const second = new LiveSession(pool, "E2026", async input => String(input).includes("/games")
        ? Response.json({ data: [{ gameCode: 66, utcDate: new Date(start).toISOString() }] })
        : Response.json({ ...header, Live: false, GameTime: "40:00", ScoreA: 83, ScoreB: 82 }), () => now);
      try {
        await second.tick([fixtures[0]], () => [{ key, level: "score", endedAt: null }]);
        assert.equal(games[0].home_score, 83);
      } finally { await second.close(); }
      const before = polls;
      for (const minute of [130, 131, 151, 359, 360]) {
        now = at(minute);
        const [final, active] = await hub.read([key, otherKey], "score");
        assert.deepEqual([final.score, final.finalAt, final.done], [[83, 82], at(120), true]);
        assert.deepEqual([active.score, active.done], [[27, 24], false]);
      }
      assert.equal(otherPolls, 5);
      assert.equal(polls, before);
      console.log("Mixed batch retains a second owner's final and polls only the active game.");
      return;
    }
    if (outcome === "overtime") {
      // Another owner withdrew the final while this session could not write.
      const other = newGame(key, start);
      observe(other, { endpoint: "header", httpStatus: 200, at: at(129) + 1000,
        data: { ...header, Quarter: "OT", GameTime: "41:00", ScoreA: 84, ScoreB: 84 } });
      await save(pool, "other", null, rowsOf(other, { collection: "collecting", finalSince: null, openedAt: start }), at(129) + 1000);
      const restored = await read(130);
      assert.deepEqual([restored.score, restored.phase, restored.finalAt, restored.done], [[84, 84], "in-progress", null, false]);
      console.log("Newer overtime withdrawal supersedes the unsaved final.");
      return;
    }
    const before = polls;
    for (const minute of [130, 360, 361]) {
      const view = await read(minute, minute === 361 ? "full" : "score");
      assert.deepEqual([view.score, view.phase, view.finalAt, view.done], [[84, 82], "final", at(120), true]);
      assert(Date.parse(view.validAt!) >= at(122));
    }
    // A later Header from another owner can supersede the in-memory correction.
    games[0].home_score = 83;
    games[0].updated_at = new Date(at(131));
    games[0].correction_due = { headerChangedAt: new Date(at(131)).toISOString() };
    assert.deepEqual((await read(362)).score, [83, 82]);
    assert.equal(polls, before);
    console.log("Failed final write, correction expiry, archive and newer saved Header passed.");
  } finally { await hub.close(); }
}

async function postgres(port: number, password: string) {
  // Only the isolated test cluster, initialized with its own user and empty database.
  assert(Number.isInteger(port) && port >= 49152 && port <= 65535);
  const pool = new Pool({ host: "127.0.0.1", port, database: "postgres", user: "live_test", password });
  let now = start;
  const demand: ViewerDemand[] = [];
  let polls = 0;
  let offline = false;
  const request: typeof fetch = async input => {
    if (String(input).includes("/games")) return Response.json({ data: [{ gameCode: 66, utcDate: new Date(start).toISOString() }] });
    polls++;
    if (offline) return new Response("", { status: 503 });
    return Response.json(String(input).includes("Header") ? header : String(input).includes("PlaybyPlay") ? plays : {});
  };
  const session = () => new LiveSession(pool, "E2026", request, () => now);
  const first = session(), second = session();
  const fixtures = [{ key, startAt: start, eligible: true, finalAt: null }];
  const tick = (s: LiveSession) => s.tick(fixtures, () => demand);
  const count = async () => (await pool.query("select * from live.collector_lease")).rowCount;
  try {
    await tick(first);
    assert.equal(pool.totalCount, 0);
    assert.equal((await pool.query("select to_regnamespace('live') as schema")).rows[0].schema, null);
    await migrate(drizzle(pool), { migrationsFolder: "drizzle/live", migrationsSchema: "live" });
    demand.push({ key, level: "score", endedAt: null });
    await tick(first);
    assert.equal(first.status, "active");
    assert.equal(polls, 1);
    assert.equal((await pool.query("select * from live.games")).rowCount, 0);
    await tick(second);
    assert.equal(second.status, "standby");
    assert.equal(polls, 1);
    demand[0].level = "full";
    await tick(first);
    assert.equal(polls, 7);
    const saved = await restore(pool, key, true, now);
    assert.deepEqual(saved?.state.data, game.data);
    await assert.rejects(save(pool, "former-owner", null, rowsOf(corrected), now));
    assert.deepEqual((await restore(pool, key, true, now))?.state.data, game.data);
    demand.length = 0;
    await tick(first);
    assert.equal(await count(), 0);
    offline = true;
    now += 30_000;
    demand.push({ key, level: "full", endedAt: null });
    await tick(second);
    assert.equal(second.status, "active");
    assert.deepEqual(second.games.get(key)?.state.data, game.data);
    await second.close();
    assert.equal(await count(), 0);
    const finalSession = new LiveSession(pool, "E2026", async input => String(input).includes("/games")
      ? Response.json({ data: [] }) : Response.json({ ...header, Live: false, GameTime: "40:00" }), () => now);
    demand[0].level = "score";
    const finalTick = () => finalSession.tick([{ ...fixtures[0], key: "E2026:71" }], () => [{ key: "E2026:71", level: "score", endedAt: null }]);
    await finalTick();
    now += 600_000;
    await finalTick();
    assert.equal(await count(), 0);
    await finalTick();
    assert.equal(await count(), 0);
    assert.equal(finalSession.status, "idle");
    await finalSession.close();
    // The other game remains active when the first score-only final falls out of the collector.
    let finishedPolls = 0;
    const pair = new LiveSession(pool, "E2026", async input => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("games")) return Response.json({ data: [] });
      if (url.searchParams.get("gamecode") === "67") {
        finishedPolls++;
        return Response.json({ ...header, Live: false, GameTime: "40:00" });
      }
      return Response.json(header);
    }, () => now);
    const paired = [67, 68].map(code => ({ ...fixtures[0], key: "E2026:" + code }));
    const cards = () => paired.map(f => ({ key: f.key, level: "score" as const, endedAt: null }));
    await pair.tick(paired, cards);
    now += 600_000;
    await pair.tick(paired, cards);
    now += 1000;
    await pair.tick(paired, cards);
    await pair.tick([], () => []);
    await pair.tick(paired, cards);
    assert.equal(finishedPolls, 1);
    await pair.close();

    const left = now;
    const late = new LiveSession(pool, "E2026", async input => {
      if (String(input).includes("PlaybyPlay")) {
        now = left + 60_001;
        return Response.json({ ...plays, SecondQuarter: [] });
      }
      return Response.json({});
    }, () => now);
    now += 59_000;
    await late.tick(fixtures, () => [{ key, level: "full", endedAt: left }]);
    assert.equal(await count(), 0);
    assert.deepEqual((await restore(pool, key, true, now))?.state.data.playbyplay?.plays, []);
    await late.close();

    // Lose the lease before the pending save, at the same time an upstream restriction arrives.
    let requests = 0;
    const halted = new LiveSession(pool, "E2026", async input => {
      requests++;
      if (String(input).includes("BoxScore")) {
        await pool.query("delete from live.collector_lease");
        return new Response("", { status: 429 });
      }
      return Response.json({ ...header, ScoreA: 38 });
    }, () => now);
    const watch = (): ViewerDemand[] => [{ key, level: "full", endedAt: null }];
    await halted.tick(fixtures, watch);
    const before = requests;
    assert.equal(halted.status, "halted");
    await halted.tick(fixtures, watch);
    assert.equal(requests, before);
    await halted.close();
    console.log("Final eviction, late correction and halt through lease loss passed.");
    // Retain the correction deadline when a score viewer leaves and returns.
    const stamp = now;
    let attempts = 0;
    const finalHeader = { ...header, Live: false, GameTime: "40:00" };
    const earlier = new LiveSession(pool, "E2026", async input => {
      if (String(input).includes("/games")) return Response.json({ data: [] });
      attempts++;
      return Response.json(finalHeader);
    }, () => now);
    const extra = [{ ...fixtures[0], key: "E2026:70" }];
    const scores = (): ViewerDemand[] => [{ key: extra[0].key, level: "score", endedAt: null }];
    await earlier.tick(extra, scores);
    now += 60_000;
    await earlier.tick(extra, () => []);
    now += 1_000;
    await earlier.tick(extra, scores);
    assert.equal(attempts, 1);
    assert.deepEqual(earlier.games.get(extra[0].key)?.state.data.header?.score, [27, 24]);
    now = stamp + 120_000;
    await earlier.tick(extra, scores);
    assert.equal(attempts, 2);
    await earlier.close();

    for (const restart of [false, true]) {
      const at = now;
      let resumed = 0;
      const feed: typeof fetch = async input => {
        if (String(input).includes("/games")) return Response.json({ data: [] });
        if (String(input).includes("Header")) {
          if (now > at) resumed++;
          return Response.json(now === at ? finalHeader : { ...finalHeader, ScoreA: 50, ScoreB: 50 });
        }
        return Response.json(String(input).includes("PlaybyPlay")
          ? { ActualQuarter: 4, Live: false, ForthQuarter: [{ NUMBEROFPLAY: 1, PLAYTYPE: "EG" }] } : {});
      };
      let owner = new LiveSession(pool, "E2026", feed, () => now);
      await owner.tick(fixtures, watch);
      if (restart) {
        await owner.close();
        owner = new LiveSession(pool, "E2026", feed, () => now);
      }
      now += 120_000;
      // The first check reloads the stored end play, so the next one reads it beside the tie.
      for (const wait of [0, 15_000]) {
        now += wait;
        await owner.tick(fixtures, () => [{ key, level: "score", endedAt: null }]);
        assert.equal(owner.games.get(key)?.state.phase, "in-progress");
      }
      await owner.close();
      const tie = await restore(pool, key, true, now);
      assert.equal(tie?.state.phase, "in-progress");
      assert.equal(tie?.lifecycle.finalSince, null);
      assert.equal(tie?.state.data.playbyplay?.plays.length, 1);
      now = at + 601_000;
      const rejoined = new LiveSession(pool, "E2026", feed, () => now);
      await rejoined.tick(fixtures, watch);
      assert.equal(resumed, 3);
      await rejoined.close();
    }
    console.log("Correction cadence and withdrawn finals through idle and restart passed.");
    for (const code of [72, 73, 74]) {
      const gameKey = "E2026:" + code;
      const list = [{ ...fixtures[0], key: gameKey }];
      const full = (): ViewerDemand[] => [{ key: gameKey, level: "full", endedAt: null }];
      const card = (): ViewerDemand[] => [{ key: gameKey, level: "score", endedAt: null }];
      const at = now;
      let playRequests = 0;
      const open = () => new LiveSession(pool, "E2026", async input => {
        if (String(input).includes("Header")) return Response.json(code === 72 ? finalHeader : header);
        if (!String(input).includes("PlaybyPlay")) return Response.json({});
        playRequests++;
        if (now === at) return Response.json(plays);
        if (now >= at + 122_000) return new Response("", { status: 503 });
        const corrected = { ...plays.SecondQuarter[0], PLAYINFO: "corrected" };
        return Response.json({ ...plays, SecondQuarter: code === 74 ? [] : [corrected] });
      }, () => now);
      const a = open(), b = open();
      await a.tick(list, full);
      now += 60_000;
      await a.tick([], () => []);
      now += 1000;
      if (code === 72) {
        await b.tick(list, card);
        now += 1000;
        await b.tick(list, full);
        assert.equal(playRequests, 1);
        now = at + 120_000;
        await b.tick(list, full);
        assert.equal(playRequests, 2);
      } else {
        await b.tick(list, full);
        const changed = (await restore(pool, gameKey, true, now))!.state.data.playbyplay;
        assert.notDeepEqual(changed, game.data.playbyplay);
        await b.close();
        now = at + 122_000;
        await a.tick(list, code === 73 ? card : full);
        assert.deepEqual((await restore(pool, gameKey, true, now))!.state.data.playbyplay, changed);
        assert.equal(playRequests, code === 73 ? 2 : 3);
      }
      await a.close();
      await b.close();
    }
    console.log("Restart upgrade deadlines and corrected or removed plays across owners passed.");
    for (const code of [75, 76, 77]) {
      const at = now;
      const gameKey = "E2026:" + code;
      const list = [{ ...fixtures[0], key: gameKey }];
      const full = (): ViewerDemand[] => [{ key: gameKey, level: "full", endedAt: null }];
      const calls: string[] = [];
      const open = () => new LiveSession(pool, "E2026", async input => {
        if (String(input).includes("Header")) {
          calls.push("header");
          return Response.json(code !== 76 && now > at ? { ...header, Quarter: "OT", GameTime: "41:00" } : finalHeader);
        }
        if (!String(input).includes("PlaybyPlay")) return Response.json({});
        calls.push("play");
        return Response.json(plays);
      }, () => now);
      const a = open(), b = open();
      await a.tick(list, full);
      if (code !== 76) {
        now = at + 60_000;
        await a.tick([], () => []);
        if (code === 77) {
          now = at + 61_000;
          await b.tick(list, full);
          now = at + 62_000;
          await a.tick(list, full);
          assert.equal(a.status, "standby");
        }
        now = at + 120_000;
        await b.tick(list, full);
        if (code === 77) {
          now = at + 121_000;
          await a.tick(list, full);
          assert.equal(a.status, "standby");
          now = at + 122_000;
          await a.tick([], () => []);
        }
        now = at + 180_000;
        await b.close();
        now = at + 601_000;
        await a.tick(list, full);
        assert.equal(a.games.get(gameKey)?.fixture.finalAt, null);
        assert.equal(calls.filter(c => c === "header").length, 3);
      } else {
        now = at + 120_000;
        await a.tick(list, full);
        now = at + 180_000;
        await a.close();
        now = at + 181_000;
        await b.tick(list, full);
        assert.equal(calls.length, 4);
        now = at + 240_000;
        await b.tick(list, full);
        assert.equal(calls.length, 6);
      }
      await a.close();
      await b.close();
    }
    console.log("Former owner revalidation and unchanged final correction deadlines passed.");
    now = start + RETENTION;
    assert.equal(await restore(pool, key, true, now), null);
    const cleanup = session();
    try {
      await cleanup.tick([{ ...fixtures[0], key: "E2026:67", startAt: now }], () => [{ key: "E2026:67", level: "score", endedAt: null }]);
      assert.equal((await pool.query("select * from live.plays")).rowCount, 0);
      assert.equal((await pool.query("select * from live.games")).rowCount, 0);
    } finally { await cleanup.close(); }
    await checkDemand(port, password);
    console.log("Isolated PostgreSQL migrations, ownership, fenced writes, idle release, recovery and cleanup passed.");
  } finally {
    await first.close();
    await second.close();
    await pool.end();
  }
}

void scoreOnlyFinal().then(async () => {
  await failedFinalWrite("stale");
  await failedFinalWrite("overtime");
  await failedFinalWrite("mixed");
  if (process.env.LIVE_SCRATCH_PORT && process.env.LIVE_SCRATCH_PASSWORD) {
    return postgres(Number(process.env.LIVE_SCRATCH_PORT), process.env.LIVE_SCRATCH_PASSWORD);
  }
});
