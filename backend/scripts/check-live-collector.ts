import { header, team, bodies } from "./live-fixtures";
import assert from "node:assert/strict";
import { newGame, observe } from "../src/live/state";
import { endpoints, type Endpoint } from "../src/live/model";

const start = Date.parse("2026-11-01T20:00:00Z");
const key = "E2026:66";
const game = newGame(key, start);
const apply = (endpoint: Endpoint, data: unknown) => observe(game, { endpoint, data, httpStatus: 200, at: start + game.revision });
for (const name of endpoints) {
  apply(name, bodies[name]);
  assert.equal(game.sources[name].status, "ok", name);
  const before = game.data[name];
  apply(name, {});
  assert.equal(game.sources[name].status, "error", name);
  assert.equal(game.data[name], before);
}
// Incomplete player or team ratings cannot replace a good box score.
const rated = { ...team, PlayersStats: [{ ...team.totr, Player_ID: "P1", Minutes: "03:00", Valuation: "-2" }] };
apply("boxscore", { Stats: [rated, team] });
const lastBox = game.data.boxscore;
assert.equal(lastBox?.[0].players[0].pir, -2);
assert.equal(lastBox?.[0].totals.pir, 0);
for (const Valuation of [undefined, null, "", " ", "none", "1.5", 1.5, false, 2 ** 31]) {
  for (const invalid of [
    { ...rated, PlayersStats: [{ ...rated.PlayersStats[0], Valuation }] },
    { ...rated, totr: { ...rated.totr, Valuation } },
  ]) {
    apply("boxscore", { Stats: [invalid, team] });
    assert.equal(game.sources.boxscore.status, "error");
    assert.equal(game.data.boxscore, lastBox);
  }
}
apply("boxscore", { Stats: [{ ...rated, totr: { ...team.totr, Valuation: -1 },
  PlayersStats: [{ ...rated.PlayersStats[0], Valuation: 0 }] }, team] });
assert.equal(game.data.boxscore?.[0].totals.pir, -1);
assert.equal(game.data.boxscore?.[0].players[0].pir, 0);
assert.equal(game.phase, "in-progress");
apply("playbyplay", { ...bodies.playbyplay, ThirdQuarter: [] });
assert.equal(game.data.playbyplay?.plays.length, 0);
apply("header", { ...header, Live: false, GameTime: "20:00", Quarter: "" });
assert.notEqual(game.phase, "final");
apply("header", { ...header, Live: false, GameTime: "40:00", ScoreB: 50 });
assert.notEqual(game.phase, "final");
for (const GameTime of [undefined, "", "40:??", "40:60", "Infinity"]) {
  apply("header", { ...header, Live: false, GameTime });
  assert.notEqual(game.phase, "final");
}
apply("header", { ...header, Quarter: "OT", GameTime: "46:00" });
assert.equal(game.data.header?.period, "OT2");
apply("header", { ...header, Live: false, GameTime: "50:00", ScoreB: 48 });
assert.equal(game.phase, "final");
assert.deepEqual(game.data.header?.score, [50, 48]);
console.log("Seven live adapters, late entry, invalid replies, breaks, overtime and corrections passed.");

import { Collector } from "../src/live/collector";
import { paths } from "../src/live/model";
import type { ViewerDemand } from "../src/live/coverage";

async function exercise() {
  let now = start;
  let calls = 0;
  let scheduleReads = 0;
  let active = 0;
  let peak = 0;
  let perGamePeak = 0;
  let status = 200;
  let scheduleStatus = 200;
  const counts = new Map<string, number>();
  const seen: string[] = [];
  const schedule = [66, 67, 68, 69].map(gameCode => ({
    gameCode, utcDate: new Date(start).toISOString(), status: "scheduled",
  }));
  const request: typeof fetch = async input => {
    const url = new URL(String(input));
    if (url.hostname === "api-live.euroleague.net") {
      scheduleReads++;
      return Response.json({ data: schedule }, { status: scheduleStatus });
    }
    const id = url.searchParams.get("gamecode")!;
    const name = endpoints.find(e => url.pathname === "/api/" + paths[e])!;
    calls++;
    seen.push(name);
    counts.set(id, (counts.get(id) ?? 0) + 1);
    perGamePeak = Math.max(perGamePeak, counts.get(id)!);
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    counts.set(id, counts.get(id)! - 1);
    return Response.json(bodies[name], { status });
  };
  const collector = new Collector("E2026", request, () => now);
  const fixture = { key, eligible: true, startAt: start, finalAt: null };
  const tracked = collector.track(fixture);
  assert.throws(() => collector.track({ ...fixture, key: "E2025:66" }));
  await collector.tick(() => []);
  assert.equal(scheduleReads + calls, 0);
  const demand: ViewerDemand[] = [{ key, level: "score", endedAt: null }];
  const tick = () => collector.tick(() => demand);
  await Promise.all([tick(), tick()]);
  assert.deepEqual(seen, ["header"]);
  assert.equal(scheduleReads, 1);
  demand.push({ key, level: "full", endedAt: null });
  for (const code of [67, 68, 69]) {
    const other = "E2026:" + code;
    collector.track({ ...fixture, key: other });
    demand.push({ key: other, level: "full", endedAt: null });
  }
  schedule[2].utcDate = new Date(start + 2 * 3600_000).toISOString();
  schedule[3].status = "postponed";
  // Changes take effect on the next schedule read. First read already took a snapshot.
  await tick();
  assert.equal(calls, 28);
  assert.equal(peak, 4);
  assert.equal(perGamePeak, 2);
  assert.equal(tracked.state.data.header?.score[0], 50);
  now += 15_000;
  await tick();
  assert.equal(calls, 40);
  now = start + 3600_000;
  await tick();
  assert.equal(scheduleReads, 2);
  assert.equal(calls, 54);
  demand.splice(1);
  status = 503;
  now += 15_000;
  await tick();
  assert.equal(calls, 55);
  assert.equal(tracked.state.data.header?.score[0], 50);
  assert.equal(tracked.state.sources.header.status, "error");
  now += 22_499;
  await tick();
  assert.equal(calls, 55);
  status = 429;
  now++;
  await tick();
  assert.equal(collector.halted, 429);
  now += 3600_000;
  await tick();
  assert.equal(calls, 56);
  assert.equal(scheduleReads, 2);
  scheduleStatus = 403;
  const blocked = new Collector("E2026", request, () => now);
  blocked.track(fixture);
  await blocked.tick(() => demand);
  assert.equal(blocked.halted, 403);
  assert.equal(calls, 56);
  console.log("Idle, sharing, upgrade, rescheduling, backoff, concurrency and halt passed.");
}

const previousHeader = game.sources.header.validAt;
apply("header", { ...header, ScoreA: false });
assert.equal(game.sources.header.validAt, previousHeader);
assert.deepEqual(game.data.header?.score, [50, 48]);
apply("evolution", { MinutesList: [0], PointsList: [[2], [0]] });
const previousSeries = game.sources.evolution.validAt;
apply("evolution", { MinutesList: [0], PointsList: ["bad", [0]] });
assert.equal(game.sources.evolution.validAt, previousSeries);
assert.deepEqual(game.data.evolution?.home, [2]);

const basket = { PLAYTYPE: "2FGM", CODETEAM: "A" };
apply("playbyplay", { ...bodies.playbyplay, CodeTeamA: "A", CodeTeamB: "B", ThirdQuarter: [
  { ...basket, NUMBEROFPLAY: 42 },
  { ...basket, NUMBEROFPLAY: 43, POINTS_A: 52, POINTS_B: 40 },
  { ...basket, NUMBEROFPLAY: 44 },
] });
assert.deepEqual(game.data.playbyplay?.plays.map(p => p.score), [null, [52, 40], [54, 40]]);

async function overtime() {
  const final = start + 90 * 60_000;
  let now = final;
  let data = { ...header, Live: false, Quarter: "4", GameTime: "40:00", RemainingPartialTime: "00:00" };
  const reads: string[] = [];
  const collector = new Collector("E2026", async input => {
    const url = new URL(String(input));
    reads.push(url.pathname.split("/").at(-1)!);
    if (url.pathname.endsWith("/games")) return Response.json({ data: [{ gameCode: 66, utcDate: new Date(start).toISOString() }] });
    const name = endpoints.find(e => url.pathname === "/api/" + paths[e])!;
    if (name === "header") return Response.json(data);
    if (name === "playbyplay") return Response.json({ ActualQuarter: 4, Live: false,
      ForthQuarter: [{ NUMBEROFPLAY: 1, PLAYTYPE: "EG", MARKERTIME: "00:00" }] });
    return Response.json(bodies[name]);
  }, () => now);
  const entry = collector.track({ key, startAt: start, eligible: true, finalAt: null });
  const detail: ViewerDemand = { key, level: "full", endedAt: null };
  const tick = () => collector.tick(() => [detail, { key, level: "score", endedAt: null }]);
  await tick();
  assert.equal(entry.state.phase, "final");
  assert.equal(Object.hasOwn(entry.state.data, "playbyplay"), false, "Publish scores before loading final details");
  await collector.finish(new Set([key]), new Set(), () => [detail]);
  assert.equal(entry.state.data.playbyplay?.ended, true);
  assert.equal(entry.state.phase, "final");
  detail.endedAt = now;
  reads.length = 0;
  now += 120_000;
  data.ScoreB = 46;
  await tick();
  assert.equal(entry.fixture.finalAt, final);
  // The tie withdraws the final in the break, before anyone reads new plays.
  now += 120_000;
  data = { ...data, ScoreB: 50, Quarter: "" };
  await tick();
  assert.equal(entry.fixture.finalAt, null);
  assert.equal(entry.state.phase, "in-progress");
  now += 15_000;
  data = { ...header, ScoreB: 50, Quarter: "OT", GameTime: "41:00", RemainingPartialTime: "04:00" };
  await tick();
  assert.equal(entry.fixture.finalAt, null);
  assert.equal(entry.state.phase, "in-progress");
  assert.equal(entry.state.data.header?.period, "OT1");
  assert.equal(entry.state.data.header?.clock, "04:00");
  assert.equal(Date.parse(entry.state.sources.header.nextCheckAt!), now + 15_000);
  now += 15_000;
  data = { ...data, ScoreA: 52, GameTime: "41:15", RemainingPartialTime: "03:45" };
  await tick();
  assert.equal(entry.state.phase, "in-progress");
  assert.equal(entry.state.data.header?.clock, "03:45");
  assert.deepEqual(reads, Array(4).fill("Header"));
  // A real overtime EG can arrive before the confirming Header, even with an earlier EG still present.
  observe(entry.state, { at: now, endpoint: "playbyplay", httpStatus: 200, data: {
    ActualQuarter: 5, Live: false, ForthQuarter: [{ NUMBEROFPLAY: 1, PLAYTYPE: "EG" }],
    ExtraTime: [{ NUMBEROFPLAY: 2, PLAYTYPE: "EG", MINUTE: 46 }],
  } });
  assert.equal(entry.state.phase, "finalizing");
  // Game time counts completed minutes, so a labelled 45:00 is OT2 with any clock. The OT1 end play is over by then.
  for (const [GameTime, RemainingPartialTime, period, phase] of [
    ["44:00", "00:01", "OT1", "finalizing"], ["45:00", "", "OT2", "in-progress"], ["45:00", "00:00", "OT2", "in-progress"],
    ["45:00", "04:32", "OT2", "in-progress"], ["46:00", "03:58", "OT2", "in-progress"], ["50:00", "", "OT3", "in-progress"],
  ]) {
    now += 15_000;
    data = { ...data, Quarter: "OT", GameTime, RemainingPartialTime };
    await tick();
    assert.deepEqual([entry.state.data.header?.period, entry.state.phase], [period, phase]);
  }
  assert.equal(reads.length, 10);
  assert(reads.every(name => name === "Header"));
  now = final + 600_000;
  data = { ...data, Live: false, GameTime: "50:00", RemainingPartialTime: "00:00" };
  await tick();
  assert.equal(entry.fixture.finalAt, now);
  console.log("Malformed data, partial scores and retracted finals passed.");
}

// Every Header situation against an end play from Q4, OT1 and OT2. It leads the Header in its own period and in breaks.
// It never ends a tied game or outlasts its period, whichever of the two replies arrives last.
{
  const live = "in-progress", ending = "finalizing", final = "final";
  const situations: [boolean, string, string, string, string[]][] = [
    [true, "4", "39:00", "00:13", [ending, ending, ending]], [true, "", "30:00", "00:00", [ending, ending, ending]],
    [true, "", "40:00", "00:00", [ending, ending, ending]], [false, "", "40:00", "00:00", [final, final, final]],
    [true, "OT", "40:00", "", [live, ending, ending]], [true, "OT", "44:00", "00:17", [live, ending, ending]],
    [true, "", "45:00", "00:00", [ending, ending, ending]], [false, "", "45:00", "00:00", [final, final, final]],
    [true, "OT", "45:00", "", [live, live, ending]], [true, "OT", "45:00", "04:32", [live, live, ending]],
    [true, "OT", "50:00", "04:32", [live, live, live]],
  ];
  for (const [Live, Quarter, GameTime, RemainingPartialTime, phases] of situations) {
    for (const [i, [name, MINUTE]] of ([["ForthQuarter", 41], ["ExtraTime", 46], ["ExtraTime", 51]] as const).entries()) {
      for (const tied of [false, true]) {
        const score = tied ? { ScoreA: 85, ScoreB: 85 } : { ScoreA: 85, ScoreB: 82 };
        const replies = {
          playbyplay: { ...bodies.playbyplay, ActualQuarter: 4, ForthQuarter: [], [name]: [{ NUMBEROFPLAY: 9, PLAYTYPE: "EG", MINUTE }] },
          header: { ...header, ...score, Live, Quarter, GameTime, RemainingPartialTime },
        };
        for (const order of [["playbyplay", "header"], ["header", "playbyplay"]] as const) {
          const state = newGame(key, start);
          for (const endpoint of order) observe(state, { at: start + 60_000, endpoint, httpStatus: 200, data: replies[endpoint] });
          assert.equal(state.phase, tied ? live : phases[i], JSON.stringify({ ...replies.header, name, MINUTE, order }));
        }
      }
    }
  }
  console.log("End plays never end a tied game or outlast their period.");
}

// A final can be withdrawn while the same end play is read again, and an older Header can follow a genuine one.
async function withdrawal() {
  let now = start + 90 * 60_000;
  const won = { ...header, Live: false, Quarter: "", GameTime: "40:00", RemainingPartialTime: "00:00", ScoreA: 85, ScoreB: 82 };
  let data = won;
  const collector = new Collector("E2026", async input => {
    const name = endpoints.find(e => new URL(String(input)).pathname === "/api/" + paths[e]);
    if (!name) return Response.json({ data: [{ gameCode: 66, utcDate: new Date(start).toISOString() }] });
    if (name === "header") return Response.json(data);
    if (name === "playbyplay") return Response.json({ ActualQuarter: 4, Live: false, ForthQuarter: [{ NUMBEROFPLAY: 1, PLAYTYPE: "EG" }] });
    return Response.json(bodies[name]);
  }, () => now);
  const entry = collector.track({ key, startAt: start, eligible: true, finalAt: null });
  const phaseOf = async (reply: typeof won, wait: number) => {
    data = reply;
    now += wait;
    await collector.tick(() => [{ key, level: "full", endedAt: null }]);
    return entry.state.phase;
  };
  assert.equal(await phaseOf(won, 0), "final");
  for (const Live of [true, false]) assert.equal(await phaseOf({ ...won, Live, ScoreA: 82 }, 120_000), "in-progress");
  assert.equal(entry.fixture.finalAt, null);
  assert.equal(await phaseOf(won, 15_000), "final");
  assert.equal(await phaseOf({ ...won, Live: true }, 120_000), "finalizing");
  assert.equal(await phaseOf(won, 15_000), "final");
  console.log("Withdrawn and repeated finals passed with a detail viewer.");
}

apply("playbyplay", { ...bodies.playbyplay, CodeTeamA: "A", CodeTeamB: "B",
  FirstQuarter: [{ ...basket, NUMBEROFPLAY: 4, POINTS_A: 2, POINTS_B: 0 }],
  ThirdQuarter: [{ ...basket, NUMBEROFPLAY: 42 }] });
assert.equal(game.data.playbyplay?.plays[1].score, null);
for (const [endpoint, bad] of Object.entries({
  playbyplay: { ...bodies.playbyplay, FirstQuarter: [], ThirdQuarter: [{}] },
  points: { Rows: [{}] },
  comparison: { ...bodies.comparison, maxLeadA: null },
  shootinggraphic: { ...bodies.shootinggraphic, FastbreakPointsA: {} },
  boxscore: { Stats: [team, { ...team, PlayersStats: [{}] }] },
})) {
  const source = endpoint as Endpoint;
  const previous = game.data[source];
  const validAt = game.sources[source].validAt;
  apply(source, bad);
  assert.equal(game.sources[source].status, "error");
  assert.equal(game.sources[source].validAt, validAt);
  assert.equal(game.data[source], previous);
}

async function partialRefresh() {
  let now = start;
  let headers = 0;
  const rows = [{ gameCode: 66, status: "postponed" }, { gameCode: 67 }, { gameCode: 66, status: "scheduled" }];
  const collector = new Collector("E2026", async input => {
    if (String(input).includes("/games")) {
      return Response.json({ data: [{ ...rows.shift(), utcDate: new Date(start).toISOString() }] });
    }
    headers++;
    return Response.json(header);
  }, () => now);
  collector.track({ key, eligible: true, startAt: start, finalAt: null });
  for (const expected of [0, 0, 1]) {
    await collector.tick(() => [{ key, level: "score", endedAt: null }]);
    assert.equal(headers, expected);
    now += 3600_000;
  }
  console.log("Partial periods, detail validation and retained postponements passed.");
}

// A cached break Header can outlive the final play. Only the Header can confirm the result.
async function breakBeforeFinal(recover: boolean) {
  let now = start + 80 * 60_000;
  let headerCalls = 0;
  let ended = false;
  let recovered = false;
  const collector = new Collector("E2026", async input => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/games")) return Response.json({ data: [] });
    const name = endpoints.find(e => url.pathname === "/api/" + paths[e])!;
    if (name === "header") {
      headerCalls++;
      if (!ended) return Response.json({ ...header, Live: false, GameTime: "30:00", Quarter: "", ScoreA: 61, ScoreB: 57 });
      if (!recovered) return new Response(null, { status: 503 });
      return Response.json({ ...header, Live: false, GameTime: "40:00", Quarter: "", ScoreA: 79, ScoreB: 82 });
    }
    if (name === "playbyplay" && ended) {
      return Response.json({ ...bodies.playbyplay, Live: false, ActualQuarter: 4, ForthQuarter: [
        { NUMBEROFPLAY: 2, PLAYTYPE: "2FGM", POINTS_A: 79, POINTS_B: 82 },
        { NUMBEROFPLAY: 3, PLAYTYPE: "EG", MARKERTIME: "00:00" },
      ] });
    }
    return Response.json(bodies[name]);
  }, () => now);
  const entry = collector.track({ key, startAt: start, eligible: true, finalAt: null });
  const tick = () => collector.tick(() => [{ key, level: "full", endedAt: null }]);
  await tick();
  assert.equal(entry.state.phase, "in-progress");
  ended = true;
  now += 15_000;
  await tick();
  assert.equal(entry.state.sources.header.status, "error");
  assert.deepEqual(entry.state.data.header?.score, [61, 57]);
  assert.equal(entry.state.data.playbyplay?.ended, true);
  assert.equal(entry.state.phase, "finalizing");
  assert.equal(entry.fixture.finalAt, null);

  now += 10 * 60_000;
  recovered = recover;
  await tick();
  assert.equal(headerCalls, 3);
  if (recover) {
    assert.deepEqual(entry.state.data.header?.score, [79, 82]);
    assert.equal(entry.state.phase, "final");
    assert.equal(entry.fixture.finalAt, now);
    now += 10 * 60_000;
  } else {
    assert.equal(entry.state.phase, "finalizing");
    assert.equal(entry.fixture.finalAt, null);
    now = start + 6 * 3600_000;
  }
  await tick();
  assert.equal(headerCalls, 3);
}

void exercise().then(overtime).then(withdrawal).then(partialRefresh)
  .then(() => breakBeforeFinal(true)).then(() => breakBeforeFinal(false))
  .then(() => console.log("Break Header, end-of-game, recovery and final deadlines passed."));
