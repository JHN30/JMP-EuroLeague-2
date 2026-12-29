import assert from "node:assert/strict";
import { mock } from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { confirmedInRound, fixtureStatus } from "../src/live/fixtureStatus.js";
import { createLiveClient } from "../src/live/client.js";
import { roundProgress, roundStatus } from "../src/dashboard/roundStatus.js";
import { gameKey, readScores, validView } from "../src/live/scores.js";

import { gameFlow, gameSpan } from "../src/live/lib/flow.js";
import { gameStatus } from "../src/live/lib/moments.js";
import { clockOrder, periodDividers, pbpRows } from "../src/live/lib/pbp.js";
import { quartersWon } from "../src/live/lib/comparison.js";
import { periodScore, runningScores } from "../src/live/lib/quarters.js";
import { hasFinalPlay, headerMinute, historyGaps, reconcileBox, settledBox } from "../src/live/lib/scoring.js";
import { describe, gameCounts } from "../src/live/lib/events.js";
import { lagging, missingFeeds } from "../src/live/lib/sources.js";
import { rotations } from "../src/live/lib/rotations.js";

{
  const header = { period: "Q4", score: [87, 87], clock: "00:13" };
  const end = [{ type: "EG", period: "Q4", clock: "00:00" }];
  assert.deepEqual(gameStatus("in-progress", header, end), { label: "Play on", tone: "live" });
  const winner = { ...header, score: [89, 87], clock: "00:00" };
  assert.equal(gameStatus("finalizing", winner, end).label, "Finalizing");
  assert.equal(gameStatus("final", winner, end).label, "Final");
}

{
  const first = { id: "1", period: "Q1", clock: "00:02", score: [2, 0], team: "A", player: "One", type: "2FGM", description: "" };
  const basket = { ...first, id: "2", period: "Q2", clock: "09:55", score: null };
  const free = { ...basket, id: "3", type: "FTM", clock: "09:40", score: [5, 0] };
  const plays = [first, basket, free];
  const gains = () => pbpRows(plays, []).map(row => row.gained);
  assert.deepEqual(periodDividers([first, basket])[1], { period: "Q2", points: null, end: null, ended: false });
  // The missing basket can belong to the end of Q1 too, so neither heading states its points.
  assert.deepEqual(periodDividers(plays).map(d => [d.points, d.end]), [[null, null], [null, [5, 0]]]);
  assert.deepEqual(gains(), [2, 0, 0]);
  assert.equal(gameFlow(plays, false), null);
  plays.push({ ...free, id: "4", score: [6, 0] });
  assert.deepEqual(gains(), [2, 0, 0, 1]);
  basket.score = [4, 0];
  assert.deepEqual(gains(), [2, 2, 1, 1]);
  assert.deepEqual(periodDividers(plays)[1].points, [4, 0]);
  assert.ok(gameFlow(plays, false));
  // If the basket row is omitted entirely, a free throw still cannot add three.
  const omitted = [first, free];
  assert.equal(gameFlow(omitted, false), null);
  assert.deepEqual(periodDividers(omitted)[1].end, [5, 0]);
  assert.equal(periodDividers(omitted)[1].points, null);
  const row = pbpRows(omitted, []).at(-1);
  assert.equal(row.gained, 0);
  assert.deepEqual(row.tags, []);
  omitted.splice(1, 0, basket);
  assert.deepEqual(pbpRows(omitted, []).map(r => r.gained), [2, 2, 1]);
  assert.equal(gameFlow(omitted, false).runs[0].size, 5);
}

{
  const first = { id: "1", period: "Q1", clock: "09:52", score: [2, 0], team: "A", player: "One", playerId: "1", type: "2FGM", description: "" };
  const tie = { ...first, id: "2", team: "B", player: "Two", playerId: "2", clock: "", score: [2, 2] };
  const third = { ...first, id: "3", clock: "09:30", type: "3FGM", score: [5, 2] };
  const plays = [first, tie, third];
  const box = ["1", "2"].map(id => ({ players: [{ id, name: id, starter: true, minutes: "00:30" }] }));
  const stints = () => rotations(box, plays, ["A", "B"], false);
  for (const clock of ["", "09:65", "10:01", "invalid"]) {
    tie.clock = clock;
    assert.equal(gameFlow(plays, false), null);
    assert.deepEqual(stints(), []);
    assert.deepEqual(pbpRows(plays, []).map(row => row.gained), [2, 2, 3]);
  }
  tie.clock = "09:40";
  const flow = gameFlow(plays, false);
  assert.equal(flow.runs[0].size, 3);
  assert.equal(flow.leading.home, 12);
  assert.equal(stints().length, 2);
  const out = { ...first, id: "4", type: "OUT", score: null, clock: "" };
  plays.push(out);
  assert.deepEqual(stints(), []);
  assert.equal(gameFlow(plays, false).runs[0].size, 3);
  out.clock = "09:25";
  assert.equal(stints()[0].players[0].seconds, 35);
}

{
  const play = (id, clock, type, team = "A", period = "OT1") => ({
    id, clock, type, team, period, player: "Player", description: "", score: null,
  });
  const plays = [
    play("regulation", "00:00", "EP", "", "Q4"),
    play("start", "", "BP", ""),
    play("turnover", "03:22", "TO"),
    play("steal", "03:20", "ST", "B"),
    play("basket", "03:21", "2FGM", "B"),
    play("unknown", "", "D"),
    play("sub", "02:13", "IN"),
    play("end", "", "EP", ""),
    play("late", "04:29", "AS"),
    play("opponent", "03:21", "AS"),
    play("next", "04:29", "AS", "A", "OT2"),
  ];
  const rows = clockOrder(pbpRows(plays, []));
  assert.deepEqual(rows.map(r => r.id), [
    "regulation", "start", "late", "turnover", "unknown", "basket", "opponent", "sub", "end", "next",
  ]);
  assert.deepEqual(rows[3].plays.map(p => p.id), ["turnover", "steal"]);
  assert.equal(rows.flatMap(row => row.plays).length, plays.length);
}

{
  const basket = { id: "q3", period: "Q3", clock: "08:00", score: [45, 42], team: "A", player: "One", type: "2FGM", description: "" };
  const box = [0, 1].map(() => ({ quarters: {}, totals: { points: 0 } }));
  assert.equal(gameFlow([basket], false), null);
  assert.deepEqual(rotations(box, [basket], ["A", "B"], false), []);
  assert.equal(periodDividers([basket])[0].points, null);
  assert.deepEqual(periodDividers([basket])[0].end, [45, 42]);
  assert.equal(pbpRows([basket], [])[0].gained, 0);
  assert.equal(periodScore(box, "Quarter1"), null);
  assert.deepEqual(quartersWon(box, 2), { won: [null, null], played: 0 });
  box[0].quarters.Quarter1 = 2;
  assert.equal(periodScore(box, "Quarter1"), null);
  assert.deepEqual(quartersWon(box, 2), { won: [null, null], played: 0 });
  box[1].quarters.Quarter1 = 0;
  assert.deepEqual(periodScore(box, "Quarter1"), [2, 0]);
  assert.deepEqual(quartersWon(box, 2), { won: [1, 0], played: 1 });
  box[0].quarters = {};
  box[1].quarters = {};
  const early = [{ ...basket, period: "Q1", clock: "09:45", score: [2, 0] }];
  assert.equal(hasFinalPlay(early, [80, 78]), false);
  assert.equal(gameSpan(early, true).end, 15);
  assert.equal(gameFlow(early, true), null);
  assert.deepEqual(rotations(box, early, ["A", "B"], true), []);
  const complete = [...early, ...["Q2", "Q3", "Q4"].map(period => ({
    ...basket, period, clock: "00:00", type: period === "Q4" ? "EG" : "EP", score: null,
  }))];
  assert.equal(hasFinalPlay(complete, [80, 78]), false);
  assert.equal(hasFinalPlay(complete, [2, 0]), true);
  assert.equal(gameFlow(complete, true).end, 2400);
  const partial = reconcileBox(box, basket.score, "Q3");
  assert.deepEqual(partial.map(t => t.totals.points), [45, 42]);
  assert.deepEqual(partial.map(t => t.quarters), [{}, {}]);
  box[0].quarters = { Quarter1: 20, Quarter2: 23 };
  box[1].quarters = { Quarter1: 20, Quarter2: 22 };
  // The box score has not reached Q3, so only the plays can say that Q2 ended at 43-42.
  assert.equal(periodScore(reconcileBox(box, basket.score, "Q3"), "Quarter3"), null);
  const full = reconcileBox(box, basket.score, "Q3", [{ ...basket, id: "q2", period: "Q2", clock: "00:02", score: [43, 42] }, basket]);
  assert.deepEqual(full.map(t => t.quarters.Quarter3), [2, 0]);
  assert.deepEqual(runningScores(full, ["Quarter1", "Quarter2", "Quarter3"]), [[20, 20], [43, 42], [45, 42]]);
  delete full[0].quarters.Quarter2;
  assert.deepEqual(runningScores(full, ["Quarter1", "Quarter2", "Quarter3"]), [[20, 20], null, null]);
  console.log("Late joins preserve cumulative scores without inventing earlier play history.");
}

{
  // The feed reports 0 for quarters that have not been played.
  const boxOf = (...quarters) => [0, 1].map(i => ({
    quarters: Object.fromEntries(Array.from({ length: Math.max(4, quarters.length) }, (_, n) =>
      [n < 4 ? `Quarter${n + 1}` : `Extra${n - 3}`, quarters[n]?.[i] ?? 0])),
    totals: { points: quarters.reduce((sum, q) => sum + q[i], 0) },
  }));
  const play = (period, type, score = null) => ({ id: `${period} ${type} ${score}`, period, clock: "05:00", team: "A", player: "One", type, score, description: "" });
  const settle = (box, score, period, plays) => {
    const settled = reconcileBox(box, score, period, plays);
    const keys = Object.keys(box[0].quarters).slice(0, period.startsWith("OT") ? 5 : Number(period.slice(1)));
    assert.deepEqual(settled.map(t => t.totals.points), score);
    return { quarters: keys.map(key => periodScore(settled, key)), after: runningScores(settled, keys), won: quartersWon(settled, keys.length) };
  };
  // The box score stopped during Q2. Halftime was 42-39 and it is now 50-45 in Q3.
  const stuck = boxOf([20, 18], [10, 9]);
  const unknown = { quarters: [[20, 18], null, null], after: [[20, 18], null, null], won: { won: [1, 0], played: 1 } };
  const half = [play("Q2", "2FGM", [42, 39]), play("Q2", "EP")];
  const third = [play("Q3", "2FGM", [44, 39]), play("Q3", "3FGM", [44, 42]), play("Q3", "3FGM", [44, 45]), play("Q3", "3FGM", [47, 45]), play("Q3", "3FGM", [50, 45])];
  assert.deepEqual(settle(stuck, [50, 45], "Q3"), unknown);
  // Plays that stopped too, or that miss the baskets around halftime, prove nothing about it.
  assert.deepEqual(settle(stuck, [50, 45], "Q3", [play("Q2", "2FGM", [30, 27])]), unknown);
  assert.deepEqual(settle(stuck, [50, 45], "Q3", [play("Q2", "2FGM", [40, 39]), ...third.slice(1)]), unknown);
  const known = { quarters: [[20, 18], [22, 21], [8, 6]], after: [[20, 18], [42, 39], [50, 45]], won: { won: [3, 0], played: 3 } };
  assert.deepEqual(settle(stuck, [50, 45], "Q3", [...half, ...third]), known);
  const recovered = boxOf([20, 18], [22, 21], [8, 6]);
  assert.equal(reconcileBox(recovered, [50, 45], "Q3"), recovered);
  assert.deepEqual(settle(recovered, [50, 45], "Q3"), known);
  // One basket behind in the same quarter: the difference can only belong to it.
  assert.deepEqual(settle(stuck, [32, 27], "Q2").quarters, [[20, 18], [12, 9]]);
  assert.deepEqual(settle(recovered, [53, 45], "Q3").quarters, [[20, 18], [22, 21], [11, 6]]);
  // One basket behind across halftime: only the plays know which quarter it was in.
  const across = boxOf([20, 18], [20, 21]);
  assert.deepEqual(settle(across, [40, 39], "Q3").quarters, [[20, 18], [20, 21], [0, 0]]);
  assert.deepEqual(settle(across, [42, 39], "Q3").quarters, [[20, 18], null, null]);
  assert.deepEqual(settle(across, [42, 39], "Q3", half).quarters, [[20, 18], [22, 21], [0, 0]]);
  assert.deepEqual(settle(across, [42, 39], "Q3", [play("Q2", "2FGM", [40, 39]), play("Q2", "EP"), play("Q3", "2FGM", [42, 39])]).quarters,
    [[20, 18], [20, 21], [2, 0]]);
  // Overtime follows the same rule.
  const regulation = [[20, 18], [22, 21], [18, 21], [20, 20]];
  assert.deepEqual(settle(boxOf(...regulation), [83, 80], "OT1").quarters.slice(3), [null]);
  // The box score lists an overtime once it has begun, so Q4 is complete.
  assert.deepEqual(settle(boxOf(...regulation, [0, 0]), [83, 80], "OT1").quarters.slice(3), [[20, 20], [3, 0]]);
  const extra = [play("Q4", "FTM", [80, 80]), play("Q4", "EP"), play("OT1", "3FGM", [83, 80])];
  assert.deepEqual(settle(boxOf(...regulation, [0, 0]), [83, 80], "OT1", extra).quarters.slice(3), [[20, 20], [3, 0]]);
  assert.deepEqual(settle(boxOf(...regulation, [3, 0]), [85, 80], "OT1").quarters.slice(3), [[20, 20], [5, 0]]);
  // The box score can reach the next quarter first. The table stays at the scoreboard's score until that follows.
  const ahead = boxOf([31, 21], [3, 0]);
  for (const [score, header, quarters] of [
    [[31, 21], { period: "", clock: "00:00", elapsed: "10:00" }, [[31, 21], [0, 0]]],
    [[29, 21], { period: "Q1", clock: "00:20", elapsed: "09:00" }, [[29, 21], [0, 0]]],
    [[34, 21], { period: "Q2", clock: "09:20", elapsed: "10:00" }, [[31, 21], [3, 0]]],
    [[0, 0], { period: "", clock: "", elapsed: "00:00" }, [[0, 0], [0, 0]]],
  ]) {
    const { box } = settledBox({ score, data: { header, boxscore: ahead, playbyplay: { plays: [play("Q2", "2FGM", [33, 21])] } } });
    assert.deepEqual(["Quarter1", "Quarter2"].map(key => periodScore(box, key)), quarters);
    assert.deepEqual(box.map(t => t.totals.points), score);
  }
  // Without a scoreboard, the box score's own total does not say that its last quarter has ended.
  const own = boxOf([27, 18]);
  own[0].totals.points = 28;
  assert.equal(settledBox({ data: { boxscore: own } }).box, own);
  // Timeouts are numbered until plays are missing. Then the count is unknown.
  const first = play("Q1", "TOUT"), gapped = [first, play("Q3", "2FGM", [44, 39]), play("Q3", "TOUT")];
  const counts = gameCounts(gapped, historyGaps(gapped));
  assert.deepEqual(gapped.map(p => /1st|2nd/.exec(describe(p, counts).detail)?.[0]), ["1st", undefined, undefined]);
  console.log("Quarter points need a complete earlier quarter, from the box score or the plays.");
}

const a = "E2026:1", b = "E2026:2";
const flush = () => new Promise(resolve => setImmediate(resolve));
const start = Date.now();
const game = (key, points = 12, revision = 1) => ({
  key, revision, score: [points, 10], phase: "in-progress", opensAt: start - 300_000,
  delayed: false, scheduled: false, done: false, validAt: new Date(start + revision * 1000).toISOString(),
});
function harness() {
  const page = new EventTarget(), browser = new EventTarget();
  browser.navigator = { onLine: true };
  const requests = [];
  const query = new QueryClient();
  const read = (keys, signal) => new Promise((resolve, reject) => requests.push({ keys, signal, resolve, reject }));
  const streams = [];
  function connect(key) {
    const source = new EventTarget();
    source.key = key;
    source.close = () => { source.closed = true; };
    source.send = (view, from = 0) => {
      const data = JSON.stringify({ from, game: { data: {}, sources: {}, ...view } });
      source.dispatchEvent(new MessageEvent(from ? "update" : "snapshot", { data }));
    };
    streams.push(source);
    return source;
  }
  const client = createLiveClient(query, { read, connect, page, browser });
  const hide = hidden => { page.hidden = hidden; page.dispatchEvent(new Event("visibilitychange")); };
  const join = (key, level = "score") => client.subscribe(key, level, () => {});
  return { page, browser, query, requests, streams, client, hide, join };
}

assert.equal(gameKey("2026", "01"), a);
assert.equal(gameKey("E2026", 1), a);
assert.equal(gameKey("U2026", 1), null);
assert.equal(gameKey("E2026", 0), null);
{
  const { client, hide, join, requests, query, browser } = harness();
  const first = join(b), second = join(a), same = join(a);
  await flush();
  assert.equal(requests.length, 1);
  assert.equal(query.isFetching(), 1);
  assert.deepEqual(requests[0].keys, [a, b]);
  same();
  hide(true);
  assert(requests[0].signal.aborted);
  hide(false);
  await flush();
  requests[1].resolve([game(a, 16, 2), game(b)]);
  await flush();
  requests[0].resolve([game(a), game(b, 99)]);
  await flush();
  assert.deepEqual(client.get(a).score, [16, 10]);
  assert.deepEqual(client.get(b).score, [12, 10]);
  browser.dispatchEvent(new Event("offline"));
  assert(!client.get(a).delayed);
  browser.dispatchEvent(new Event("online"));
  await flush();
  requests.at(-1).resolve([game(a), game(b)]);
  await flush();
  assert.deepEqual(client.get(a).score, [16, 10]);
  assert(!client.get(a).delayed);
  hide(true);
  hide(false);
  await flush();
  requests.at(-1).reject(Error("unavailable"));
  await flush();
  assert.deepEqual(client.get(a).score, [16, 10]);
  assert(!client.get(a).delayed);
  first();
  second();
  assert.equal(query.isFetching(), 0);
  query.clear();
}
console.log("Shared query, visibility, cancellation, late responses and delayed scores passed.");

{
  const { client, join, requests, streams, page, browser, query, hide } = harness();
  const passive = join(a, "passive");
  await flush();
  assert.equal(requests.length + streams.length, 0);
  const card = join(a);
  await flush();
  const leave = join(a, "full"), other = join(a, "full");
  await flush();
  assert(requests[0].signal.aborted);
  assert.equal(streams.length, 1);
  const [original] = streams;
  original.send(game(a, 17, 4));
  requests[0].resolve([game(a)]);
  await flush();
  assert.deepEqual(client.get(a).score, [17, 10]);
  leave();
  assert(!original.closed);
  original.send(game(a, 21, 7), 4);
  assert.deepEqual(client.get(a).score, [21, 10]);
  original.send(game(a, 80, 10), 6);
  assert(original.closed);
  assert(!client.get(a).delayed);
  assert.deepEqual(client.get(a).score, [21, 10]);
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal(streams.length, 2);
  const renewed = streams[1];
  renewed.send(game(a, 22, 11));
  original.send(game(a, 90, 12), 7);
  assert(!client.get(a).delayed);
  assert.deepEqual(client.get(a).score, [22, 10]);
  hide(true);
  assert(renewed.closed);
  assert(!client.get(a).delayed);
  hide(false);
  const leaveB = join(b, "full");
  other();
  card();
  await flush();
  assert.equal(streams.length, 3);
  assert.equal(streams[2].key, b);
  renewed.send(game(a, 100, 13), 11);
  assert.deepEqual(client.get(a).score, [22, 10]);
  streams[2].send(game(b, 33, 3));
  page.dispatchEvent(new Event("freeze"));
  assert(streams[2].closed);
  page.dispatchEvent(new Event("resume"));
  await flush();
  assert.equal(streams.length, 4);
  streams[3].dispatchEvent(new Event("error"));
  assert(!client.get(b).delayed);
  browser.dispatchEvent(new Event("pagehide"));
  browser.dispatchEvent(new Event("pageshow"));
  await flush();
  assert.equal(streams.length, 5);
  streams[4].send({ ...game(b, 34, 4), phase: "final", done: true });
  assert(streams[4].closed);
  assert.deepEqual(client.get(b).score, [34, 10]);
  leaveB();
  passive();
  assert.equal(streams.filter(s => !s.closed).length, 0);
  query.clear();
}
console.log("Single stream, gaps, reconnects, old game events, frozen pages, navigation and final shutdown passed.");

const batchKeys = Array.from({ length: 11 }, (_, i) => gameKey("2026", i + 1));
const kept = await readScores(batchKeys, async (season, list) => {
  const codes = list.split(",");
  assert.equal(season, "2026");
  assert(codes.length <= 10);
  if (codes.includes("2")) return new Response(null, { status: 404 });
  return Response.json({ games: codes.map(code => game(gameKey(season, code))) });
});
assert.deepEqual(kept.map(g => g.key), batchKeys.filter(key => key !== b));
console.log("Bounded score batches and continued coverage after publication passed.");

for (const level of ["score", "full"]) {
  const { join, hide, client, requests, streams, query } = harness();
  const leave = join(a, level);
  const send = async view => {
    await flush();
    if (level === "full") streams.at(-1).send(view);
    else requests.at(-1).resolve([view]);
    await flush();
  };
  const restored = { ...game(a, 29), delayed: true, validAt: null };
  await send(restored);
  assert.deepEqual(client.get(a).score, [29, 10]);
  hide(true);
  hide(false);
  const confirmed = game(a, 45, 3);
  await send(confirmed);
  hide(true);
  hide(false);
  await send(restored);
  assert.deepEqual(client.get(a).score, confirmed.score);
  assert.equal(client.get(a).validAt, confirmed.validAt);
  assert(!client.get(a).delayed);
  hide(true);
  hide(false);
  await send(game(a, 43, 4));
  assert.deepEqual(client.get(a).score, [43, 10]);
  assert(!client.get(a).delayed);
  leave();
  query.clear();
}

{
  const { join, client, streams, query } = harness();
  for (let i = 1; i <= 10; i++) {
    const key = gameKey("2026", i);
    const passive = join(key, "passive");
    const first = join(key, "full"), second = join(key, "full");
    await flush();
    streams.at(-1).send({ ...game(key), done: i % 2 === 0,
      data: { playbyplay: { plays: [{ id: "1" }] } }, sources: { header: {} } });
    first();
    assert.equal(client.get(key).data.playbyplay.plays.length, 1);
    second();
    assert.equal(client.get(key).data, undefined);
    assert.equal(client.get(key).sources, undefined);
    assert.deepEqual(client.get(key).score, [12, 10]);
    passive();
  }
  query.clear();
}
console.log("Undated restore, confirmed downward corrections and release of active and final detail passed.");

{
  const { join, client, streams, query } = harness();
  const final = { ...game(a, 70, 15), score: [70, 65], done: true, phase: "final",
    data: { header: { score: [70, 65] }, playbyplay: { plays: [{ id: "1" }] } } };
  let leave = join(a, "full");
  await flush();
  streams.at(-1).send(final);
  leave();
  assert.equal(client.get(a).data, undefined);
  for (const score of [[70, 65], [60, 55]]) {
    leave = join(a, "full");
    await flush();
    streams.at(-1).send({ ...final, validAt: null, score, data: { ...final.data, header: { score } } });
    const view = client.get(a);
    assert.deepEqual(view.score, final.score);
    assert.equal(view.validAt, final.validAt);
    assert(view.done && streams.at(-1).closed);
    assert.deepEqual(view.data.playbyplay.plays, [{ id: "1" }]);
    if (score[0] === 70) {
      assert.deepEqual(view.data.header.score, final.score);
      assert(!view.delayed);
    } else {
      assert.equal(view.data.header, undefined);
      assert(view.delayed);
    }
    leave();
    assert.equal(client.get(a).data, undefined);
  }
  query.clear();
}
console.log("Reopening stored finals restores details without regressing confirmed scores.");

// No reload between seeing a live score and revisiting its card the next day.
for (const [period, score, finalAt, expected] of [
  ["Q3", [48, 43], start + 2000, "final"],
  ["OT1", [80, 75], start, "in-progress"],
  ["OT1", [81, 79], start, "in-progress"],
]) {
  const { join, client, requests, query } = harness();
  const leave = join(a);
  await flush();
  requests[0].resolve([{ ...game(a), period, score, clock: "07:30" }]);
  await flush();
  leave();
  const back = join(a, "saved");
  await flush();
  requests[1].resolve([{ ...game(a), score: [80, 75], phase: "final", done: true, validAt: null, finalAt }]);
  await flush();
  const result = client.get(a);
  assert.equal(result.phase, expected);
  assert.deepEqual(result.score, expected === "final" ? [80, 75] : score);
  assert.equal(result.validAt, expected === "final" ? null : game(a).validAt);
  assert.equal(client.confirmed().size, 0);
  back();
  query.clear();
}
console.log("Returning viewers accept a later saved final and keep newer overtime corrections.");


{
  const { join, client, streams, hide, query } = harness();
  const leave = join(a, "full");
  const feed = (revision, points, observed, playTime, plays) => ({
    ...game(a, points, revision), validAt: observed,
    data: { header: { score: [points, 10] }, playbyplay: { plays } },
    sources: { header: { validAt: observed }, playbyplay: { validAt: playTime } },
  });
  const early = new Date(start - 90_000).toISOString();
  const current = new Date(start).toISOString();
  const later = new Date(start + 15_000).toISOString();
  await flush();
  streams[0].send(feed(7, 45, current, current, [1, 2]));
  hide(true);
  hide(false);
  await flush();
  streams[1].send(feed(1, 43, early, early, [1]));
  const held = client.get(a);
  assert(!held.delayed);
  assert.deepEqual(held.data.header.score, [45, 10]);
  assert.equal(held.sources.header.validAt, current);
  assert.deepEqual(held.data.playbyplay.plays, [1, 2]);
  assert.equal(held.sources.playbyplay.validAt, current);
  streams[1].send(feed(2, 47, later, null, []), 1);
  assert.deepEqual(client.get(a).score, [47, 10]);
  assert.deepEqual(client.get(a).data.playbyplay.plays, [1, 2]);
  streams[1].send(feed(3, 47, later, later, [1]), 2);
  assert.deepEqual(client.get(a).data.playbyplay.plays, [1]);
  assert.equal(client.get(a).sources.playbyplay.validAt, later);
  assert(!client.get(a).delayed);
  leave();
  query.clear();
}
console.log("Independent Header and play freshness through standby and newer removals passed.");

// An update carries only the feeds that changed, and null for one that is gone.
import { gameStream } from "../src/live/stream.js";
{
  mock.timers.enable({ apis: ["setTimeout"] });
  const sources = [], games = [];
  const select = gameStream(() => {
    const source = new EventTarget();
    source.close = () => { source.closed = true; };
    sources.push(source);
    return source;
  }, view => games.push(view), () => {});
  const send = (revision, data, from = 0) => {
    const body = JSON.stringify({ from, game: { ...game(a, 12, revision), data, sources: {} } });
    sources.at(-1).dispatchEvent(new MessageEvent(from ? "update" : "snapshot", { data: body }));
  };
  const full = { header: { period: "Q1" }, boxscore: ["box"], playbyplay: { plays: [1, 2] }, evolution: { minutes: [1] } };
  select(a);
  await flush();
  send(1, full);
  send(2, {}, 1);
  assert.deepEqual(games.at(-1).data, full);
  send(3, { playbyplay: { plays: [1] } }, 2);
  assert.deepEqual(games.at(-1).data, { ...full, playbyplay: { plays: [1] } });
  assert.deepEqual(games[1].data, full);
  send(4, { evolution: null }, 3);
  const { evolution: _removed, ...rest } = { ...full, playbyplay: { plays: [1] } };
  assert.deepEqual(games.at(-1).data, rest);
  // A gap publishes nothing. The next connection knows only its own snapshot.
  send(6, { boxscore: ["missed"], header: null }, 5);
  assert.equal(games.length, 4);
  assert.deepEqual(games.at(-1).data, rest);
  assert(sources[0].closed);
  mock.timers.tick(1000);
  assert.equal(sources.length, 2);
  send(7, { header: { period: "Q2" }, boxscore: ["new"] });
  send(8, { header: { period: "Q3" } }, 7);
  assert.deepEqual(games.at(-1).data, { header: { period: "Q3" }, boxscore: ["new"] });
  select(undefined);
  mock.timers.reset();
}
{
  // A feed that is checked again without a change is current, so its panel must not read as delayed.
  const { client, join, streams, query } = harness();
  const leave = join(a, "full");
  await flush();
  const checked = ms => Object.fromEntries(["header", "boxscore", "playbyplay"].map(name =>
    [name, { status: "ok", validAt: new Date(start + ms).toISOString() }]));
  const view = (revision, ms) => ({ ...game(a, 12, revision), validAt: new Date(start + ms).toISOString(), sources: checked(ms) });
  streams[0].send({ ...view(1, 0), data: { header: { score: [12, 10] }, boxscore: ["box"], playbyplay: { plays: [1] } } });
  streams[0].send({ ...view(2, 60_000), data: { playbyplay: { plays: [1, 2] } } }, 1);
  const latest = client.get(a);
  assert.deepEqual(latest.data, { header: { score: [12, 10] }, boxscore: ["box"], playbyplay: { plays: [1, 2] } });
  assert.deepEqual(latest.sources, checked(60_000));
  assert(!lagging(latest, "boxscore"));
  // Omitting a feed retains it. An explicit withdrawal must also reach the rendered view.
  const send = (revision, data) => streams[0].send({ ...view(revision, revision * 60_000), data }, revision - 1);
  send(3, { evolution: { minutes: [1, 2] } });
  assert.deepEqual(client.get(a).data.evolution.minutes, [1, 2]);
  send(4, { evolution: null });
  assert.deepEqual(client.get(a).data, latest.data);
  send(5, {});
  assert.deepEqual(client.get(a).data, latest.data);
  send(6, { evolution: { minutes: [1] } });
  assert.deepEqual(client.get(a).data.evolution.minutes, [1]);
  leave();
  query.clear();
}
console.log("Partial updates rebuild the complete game, drop removed feeds and restart from a new snapshot after a gap.");

import { gameDay, groupFor, inWindow, scoreWindow } from "../src/live/gameDay.js";
{
  const midnight = new Date(2026, 11, 4, 0, 5).getTime();
  const row = (gameCode, minutes, status = "scheduled") => ({
    gameCode, scheduledAt: minutes == null ? null : new Date(midnight + minutes * 60_000).toISOString(),
    phaseCode: "RS", roundNumber: 11, status,
  });
  const slate = [row(2, 60), row(1, 60), row(3, -65), row(4, null), row(5, -600), row(6, 70, "postponed")];
  assert.deepEqual(gameDay(slate, midnight).today.map(g => g.gameCode), [3, 1, 2, 6]);
  assert(!inWindow(slate[0], midnight));
  assert(inWindow(slate[0], midnight + 55 * 60_000));
  assert(!inWindow(row(7, 0, "cancelled"), midnight));
  assert.equal(groupFor(slate[2], undefined, midnight), "Awaiting update");
  assert.equal(groupFor(slate[2], { phase: "in-progress" }, midnight), "Awaiting update");
  assert.equal(groupFor(slate[2], game(a), midnight), "Live");
  const later = [row(9, 1440), row(8, 1440), { ...row(10, 1450), phaseCode: "PO" }];
  assert.deepEqual(gameDay([slate[5], ...later], midnight).next.map(g => g.gameCode), [8, 9]);
  assert.deepEqual(gameDay([row(3, -1, "completed"), ...later], midnight).next, []);
  assert.deepEqual(gameDay([], midnight), { today: [], recent: [], next: [] });
  assert.deepEqual(gameDay(slate, midnight).recent.map(g => g.gameCode), [5]);
  assert.equal(scoreWindow(row(1, -369), midnight), "score");
  assert.equal(scoreWindow(row(1, -370), midnight), "saved");
  assert.equal(scoreWindow(row(1, -1809), midnight), "saved");
  assert.equal(scoreWindow(row(1, -1810), midnight), null);
  for (const status of ["completed", "cancelled", "postponed"]) {
    assert.equal(scoreWindow(row(1, -600, status), midnight), null);
  }
}
console.log("Local midnight, ordering, openings, exclusions and quiet-day fallback passed.");

{
  const { client, requests, streams, join, hide, query } = harness();
  const snapshots = [];
  const stop = client.observe(() => snapshots.push([...client.confirmed()]));
  await flush();
  assert.equal(requests.length + streams.length, 0);
  const leave = join(a, "full");
  await flush();
  const source = streams[0];
  source.send(game(a));
  assert.deepEqual([...client.confirmed()], [a]);
  client.observe(() => {})();
  join(a, "passive")();
  assert.deepEqual([...client.confirmed()], [a]);
  assert.equal(streams.length, 1);
  assert.equal(requests.length, 0);
  source.send({ ...game(a, 10, 2), delayed: true }, 1);
  source.send({ ...game(a, 10, 3), phase: "pregame" }, 2);
  source.send(game(a, 10, 4), 3);
  source.send({ ...game(a, 10, 5), phase: "final", done: true }, 4);
  assert.deepEqual(snapshots, [[a], [], [a], []]);
  leave();
  hide(true);
  hide(false);
  await flush();
  assert.equal(streams.length, 1);
  assert.equal(requests.length, 0);
  stop();
  query.clear();
}
console.log("Passive coverage follows confirmed games without creating or prolonging demand.");

{
  const { client, requests, streams, join, query } = harness();
  const snapshots = [];
  const stop = client.observe(() => snapshots.push([...client.finals()]));
  const leave = join(a, "full");
  await flush();
  const source = streams[0];
  source.send({ ...game(a), phase: "final" });
  assert.deepEqual(snapshots, [[a]]);
  assert.equal(client.results().has(a), false);
  source.send({ ...game(a, 12, 2), phase: "finalizing" }, 1);
  assert.equal(client.finals().size, 0);
  source.send({ ...game(a, 12, 3), phase: "final" }, 2);
  assert.deepEqual([...client.finals()], [a]);
  const fixtures = Array.from({ length: 10 }, (_, i) => ({ gameCode: i + 1, scheduledAt: new Date(start).toISOString() }));
  const finals = new Set([a, b, "E2026:3", "E2026:4", "E2026:5", "E2025:6", "E2026:11"]);
  const now = new Date(start);
  const progress = () => roundProgress(fixtures, now, "2026", new Set(), finals);
  const status = () => roundStatus(progress().games, now).line;
  assert.match(status(), /5 of 10 games played/);
  assert.equal(progress().partial, true);
  assert.equal(roundProgress(fixtures, now, null, new Set(), finals).games, fixtures);
  const duplicate = [fixtures[0], { ...fixtures[0], gameCode: "01", played: true }, fixtures[2]];
  const mixed = roundProgress(duplicate, now, "2026", new Set(), finals);
  assert.equal(roundStatus(mixed.games, now).line, "Under way · 2 of 3 games played");
  assert.equal(fixtures[0].played, undefined);
  for (const row of fixtures.slice(0, 5)) row.played = true;
  assert.match(status(), /5 of 10 games played/);
  for (const row of fixtures.slice(5)) row.played = true;
  assert.equal(status(), "10 of 10 games played");
  const excluded = [{ gameCode: 1, status: "postponed" }, { gameCode: 2, status: "cancelled" }];
  assert.deepEqual(roundProgress(excluded, now, "2026", new Set(), finals).games, excluded);
  query.setQueryData(["games", "2026", "played"], { games: [fixtures[0]] });
  assert.equal(client.finals().size, 0);
  assert.equal(client.results().get(a).played, true);
  leave();
  stop();
  assert.equal(requests.length, 0);
  assert.equal(streams.length, 1);
  query.clear();
}

{
  const { client, requests, streams, join, query } = harness();
  const leaveGame = join(a, "full");
  await flush();
  streams[0].send({ ...game(a), score: [85, 82], phase: "final", period: "Q4", clock: "00:00" });
  assert.equal(client.confirmed().size, 0);
  assert.deepEqual([...client.finals()], [a]);
  leaveGame();
  const leaveCard = join(a);
  await flush();
  requests[0].resolve([{ ...game(a, 85, 2), score: [85, 85], period: "OT1", clock: "04:00" }]);
  await flush();
  const resumed = client.get(a);
  assert.equal(fixtureStatus(resumed), "Live · OT1 · 04:00");
  assert.equal(groupFor({ played: false }, resumed, start), "Live");
  assert.equal(client.finals().size, 0);
  assert.deepEqual([...client.confirmed()], [a]);
  assert.equal(streams.length, 1);
  assert.equal(streams[0].closed, true);
  assert.equal(requests.length, 1);
  leaveCard();
  query.clear();
}
console.log("A score-only overtime correction restores the live clock and count.");

// Interruptions only become stale when the freshness window ends. Timers and Date share one mocked clock.
mock.timers.enable({ apis: ["setTimeout", "Date"], now: start });
{
  const { client, join, streams, requests, query, hide } = harness();
  const live = (points, revision, clock) => ({ ...game(a, points[0], revision), score: points, period: "Q1", clock });
  const stats = { boxscore: ["old box"], playbyplay: { plays: [1, 2] } };
  const sources = at => Object.fromEntries(["header", "boxscore", "playbyplay"].map(name =>
    [name, { status: "ok", validAt: new Date(start + at).toISOString() }]));
  const card = join(a), other = join(b);
  await flush();
  assert.equal(client.get(a), undefined);
  requests[0].resolve([live([10, 6], 1, "05:10"), game(b, 0)]);
  await flush();
  assert.deepEqual(client.get(b).score, [0, 10]);
  const same = () => {
    const view = client.get(a);
    assert.deepEqual([view.score, view.period, view.clock, view.delayed], [[10, 6], "Q1", "05:10", false]);
    assert(client.confirmed().has(a));
  };
  // Pending, then failed poll.
  mock.timers.tick(15_000);
  await flush();
  assert.equal(requests.length, 2);
  same();
  requests[1].reject(Error("unavailable"));
  await flush();
  same();
  // Card to detail, a stream error, a hidden tab and a snapshot from a server without the Header.
  const leave = join(a, "full");
  card();
  same();
  await flush();
  streams[0].send({ ...live([10, 6], 2, "05:10"), data: stats, sources: sources(2000) });
  streams[0].dispatchEvent(new Event("error"));
  same();
  hide(true);
  hide(false);
  await flush();
  streams.at(-1).send({ ...live([10, 6], 1, null), score: null, validAt: null, phase: "waiting", delayed: true });
  same();
  assert.deepEqual(client.get(a).data.playbyplay.plays, [1, 2]);
  assert.equal(client.get(b).data, undefined);
  // The partial snapshot must not extend the original window.
  mock.timers.tick(44_000);
  same();
  mock.timers.tick(1000);
  const last = client.get(a);
  assert(last.delayed && !client.confirmed().has(a));
  assert.deepEqual(last.score, [10, 6]);
  assert.equal(fixtureStatus(last), "Last · Q1 · 05:10");
  // Only plays lag in the recovery. The scoreboard is current and the plays stay.
  await flush();
  mock.timers.tick(1000);
  await flush();
  const box = { ...sources(60_000), playbyplay: { status: "waiting", validAt: null } };
  streams.at(-1).send({ ...live([17, 13], 60, "03:42"), data: { boxscore: ["new box"] }, sources: box });
  const back = client.get(a);
  assert.equal(fixtureStatus(back), "Live · Q1 · 03:42");
  assert(client.confirmed().has(a));
  assert.deepEqual(back.data, { boxscore: ["new box"], playbyplay: { plays: [1, 2] } });
  assert(lagging(back, "playbyplay") && !lagging(back, "boxscore"));
  streams.at(-1).send({ ...live([15, 13], 61, "03:42"), data: { playbyplay: { plays: [1] } }, sources: sources(61_000) }, 60);
  assert.deepEqual(client.get(a).score, [15, 13]);
  assert.deepEqual(client.get(a).data.playbyplay.plays, [1]);
  // A suspended page can miss its timer. Returning compares the clock before showing the score as current.
  hide(true);
  mock.timers.setTime(Date.now() + 1);
  const wake = Date.now() + 60_000;
  const real = Date.now;
  Date.now = () => wake;
  hide(false);
  Date.now = real;
  assert(client.get(a).delayed && !client.confirmed().has(a));
  leave();
  other();
  assert.equal(client.get(a).data, undefined);
  query.clear();
}

// A late viewer receives the same Header just before expiry. The server clock is
// deliberately different from the browser's. Neither a failed poll nor a reconnect
// gives the late viewer a new window.
for (const [phase, limit] of [["in-progress", 45_000], ["final", 150_000]]) {
  const early = harness(), late = harness();
  const server = Date.now() + (phase === "final" ? -3600_000 : 3600_000);
  const header = { ...game(a), phase, validAt: new Date(server).toISOString(), serverTime: server };
  const leaveEarly = early.join(a, "full");
  await flush();
  early.streams[0].send(header);
  mock.timers.tick(limit - 5000);
  const leaveLate = late.join(a);
  await flush();
  const cached = { ...header, serverTime: server + limit - 5000 };
  late.requests[0].resolve([cached]);
  await flush();
  assert.equal(late.client.get(a).delayed, false);
  late.hide(true);
  late.hide(false);
  await flush();
  late.requests[1].reject(Error("interrupted"));
  await flush();
  const closeDetail = late.join(a, "full");
  await flush();
  late.streams[0].send(cached);
  mock.timers.tick(4999);
  for (const viewer of [early, late]) {
    assert(!viewer.client.get(a).delayed);
    assert.equal(viewer.client.confirmed().has(a), phase === "in-progress");
  }
  mock.timers.tick(1);
  for (const viewer of [early, late]) {
    assert(viewer.client.get(a).delayed && !viewer.client.confirmed().has(a));
    assert.deepEqual(viewer.client.get(a).score, header.score);
  }
  late.streams[0].send({ ...cached, revision: 2 }, 1);
  assert(late.client.get(a).delayed);
  const next = server + limit + 1000;
  late.streams[0].send({ ...header, revision: 3, validAt: new Date(next).toISOString(), serverTime: next }, 2);
  assert(!late.client.get(a).delayed);
  leaveLate();
  closeDetail();
  leaveEarly();
  early.query.clear();
  late.query.clear();
}
console.log("Late joins share the original score deadline despite clock skew, failed polls and repeated snapshots.");

// Other feeds repeat the same Header. Only a newer Header restarts its window.
for (const [phase, limit] of [["in-progress", 45_000], ["final", 150_000]]) {
  const { client, join, streams, query, hide } = harness();
  const leave = join(a, "full");
  await flush();
  const base = Date.now();
  let revision = 0;
  const send = (validAt, extra) => streams.at(-1).send({ ...game(a, 10, revision + 1), phase,
    validAt: new Date(validAt).toISOString(), data: { points: [revision] }, ...extra }, revision++);
  send(base);
  mock.timers.tick(7500);
  send(base);
  assert.deepEqual(client.get(a).data.points, [1]);
  mock.timers.tick(limit - 7501);
  assert(!client.get(a).delayed);
  mock.timers.tick(1);
  assert(client.get(a).delayed);
  await flush();
  mock.timers.tick(1000);
  await flush();
  if (streams.at(-1) !== streams[0]) revision = 0;
  send(base);
  assert(client.get(a).delayed && !client.confirmed().has(a));
  assert.deepEqual(client.get(a).score, [10, 10]);
  send(Date.now(), { score: [8, 10] });
  assert(!client.get(a).delayed);
  assert.deepEqual(client.get(a).score, [8, 10]);
  // A repeated Header cannot hide an explicit delay or outlive a suspended tab.
  const last = client.get(a).validAt;
  send(Date.parse(last), { delayed: true, score: [8, 10] });
  assert(client.get(a).delayed);
  send(Date.now() + 1, { score: [8, 10] });
  const wake = Date.now() + limit + 1000;
  const real = Date.now;
  hide(true);
  Date.now = () => wake;
  hide(false);
  Date.now = real;
  assert(client.get(a).delayed && !client.confirmed().has(a));
  leave();
  query.clear();
}

{
  const { client, join, streams, requests, query } = harness();
  const leave = join(a, "full");
  await flush();
  streams[0].send(game(a));
  leave();
  assert.deepEqual([...client.confirmed()], [a]);
  const scores = [];
  const stop = client.observe(() => scores.push(client.results().get(a)?.localScore));
  const publish = localScore => query.setQueryData(["games", "2026", "played"], { games: [
    { gameCode: 1, played: true, status: "completed", localScore, roadScore: 75, localTeam: { name: "Kept by the list" } }] });
  publish(80);
  assert.equal(client.confirmed().size, 0);
  assert.deepEqual(client.get(a).score, [12, 10]);
  assert.equal(streams.length + requests.length, 1);
  // A correction replaces the first result, and older live data cannot bring the game back.
  publish(81);
  publish(81);
  assert.deepEqual(scores, [80, 80, 81]);
  assert.equal("localTeam" in client.results().get(a), false);
  const leaveLate = join(a);
  await flush();
  requests[0].resolve([game(a, 14, 2)]);
  await flush();
  assert.equal(client.confirmed().size, 0);
  assert.equal(client.results().get(a).localScore, 81);
  stop();
  leaveLate();
  query.clear();
}
// Any page can be the first to load a result, so every response that lists games must count.
{
  const row = { gameCode: 1, played: true, status: "completed", localScore: 80, roadScore: 75 };
  const club = (home, pointsFor, pointsAgainst) => ({ clubCode: "X", games: [{ gameCode: 1, home, pointsFor, pointsAgainst }] });
  const sources = [
    [["games", "2026", "played", "desc", "cards"], { games: [row] }], [["fixtures", "2026", "RS", 1], { games: [row] }],
    [["team-games", "2026", "MAD"], { games: [row] }], [["player-games", "2026", "P1"], { games: [{ ...row, points: 12 }] }],
    [["game", "2026", "1"], { game: row }], [["live-schedule", "2026"], [row]], [["overview-played-games", "2026"], [row]],
    [["postseason-series", "2026"], { series: [{ games: [{ gameCode: 1, localScore: 80, roadScore: 75 }] }] }],
    [["phase-results", "2026", "RS"], { results: [club(true, 80, 75)] }], [["phase-results", "2026", "PO"], { results: [club(false, 75, 80)] }],
    [["head-to-head", "MAD", "BAR"], [{ ...row, seasonCode: "E2026" }]],
    [["player-career", "P1", "2026,2025"], [{ seasonCode: "2025", games: [] }, { seasonCode: "2026", games: [{ ...row, points: 12 }] }]],
  ];
  for (const [key, data] of sources) {
    for (const cached of [true, false]) {
      const query = new QueryClient();
      if (cached) query.setQueryData(key, data);
      const page = new EventTarget(), browser = Object.assign(new EventTarget(), { navigator: { onLine: true } });
      const client = createLiveClient(query, { page, browser });
      if (!cached) query.setQueryData(key, data);
      const { played, localScore, roadScore } = client.results().get(a) ?? {};
      assert.deepEqual([played, localScore, roadScore], [true, 80, 75], key.join());
      assert.equal(client.results().size, 1);
      query.clear();
    }
  }
  const { client, query } = harness();
  const none = { ...row, played: false, status: "scheduled", localScore: null, roadScore: null };
  query.setQueryData(["games", "2026"], { games: [none, { ...none, status: "awaiting_result", localScore: 80, roadScore: 75 }] });
  query.setQueryData(["games", "2025"], { games: [row] });
  query.setQueryData(["postseason-series", "2026"], { series: [{ games: [{ gameCode: 1, localScore: null, roadScore: null }] }, {}] });
  for (const data of [null, "text", 7, {}, { games: 12 }, { series: 3 }, [null, 1]]) query.setQueryData(["other", "2026"], data);
  assert.deepEqual([...client.results().keys()], ["E2025:1"]);
  // A forfeit keeps its name whichever response comes first. Only the game's own row reports it.
  const series = { series: [{ games: [{ gameCode: 1, localScore: 20, roadScore: 0 }] }] };
  const own = { games: [{ ...row, localScore: 20, roadScore: 0, gameStatus: "Walkover" }] };
  for (const [season, order] of [["2024", [series, own]], ["2023", [own, series]]]) {
    order.forEach((data, i) => query.setQueryData([i, season], data));
    assert.equal(client.results().get(`E${season}:1`).gameStatus, "Walkover");
  }
  query.clear();
}
console.log("Every response with an official result ends the live score, and nothing else does.");
{
  const halted = { ...game(a), status: "halted", done: true, delayed: true, period: "Q3", clock: "09:02", score: [42, 40] };
  for (const level of ["score", "full"]) {
    const { client, requests, streams, join, query, hide, page, browser } = harness();
    const leave = join(a, level);
    await flush();
    if (level === "score") requests[0].resolve([halted]);
    else streams[0].send(halted);
    await flush();
    mock.timers.tick(180_000);
    await flush();
    assert.equal(fixtureStatus(client.get(a)), "Last · Q3 · 09:02");
    assert.equal(client.confirmed().size, 0);
    assert.equal(requests.length + streams.length, 1);
    if (level === "full") assert.equal(streams[0].closed, true);
    // Returning to the tab only refreshes the game that is still running.
    const other = join(b);
    await flush();
    requests.at(-1).resolve([game(b)]);
    await flush();
    const before = requests.length;
    for (let i = 0; i < 2; i++) {
      hide(true);
      hide(false);
      page.dispatchEvent(new Event("freeze"));
      page.dispatchEvent(new Event("resume"));
      browser.dispatchEvent(new Event("offline"));
      browser.dispatchEvent(new Event("online"));
      await flush();
      requests.at(-1).resolve([game(b, 12, i + 2)]);
      await flush();
    }
    assert(requests.length > before);
    assert(requests.slice(before).every(({ keys }) => keys.join() === b));
    assert.equal(streams.length, level === "full" ? 1 : 0);
    assert.equal(fixtureStatus(client.get(a)), "Last · Q3 · 09:02");
    leave();
    // A card subscribes again each time it scrolls into view. It asked once already.
    const place = {}, asked = () => requests.length + streams.length;
    let release = client.subscribe(a, level, () => {}, place);
    await flush();
    const once = asked();
    if (level === "score") requests.at(-1).resolve([halted, game(b, 12, 6)]);
    else streams.at(-1).send(halted);
    await flush();
    for (const next of ["passive", level, "passive", level]) {
      release();
      release = client.subscribe(a, next, () => {}, place);
      await flush();
    }
    assert(requests.slice(once).every(({ keys }) => !keys.includes(a)));
    assert.equal(streams.length, level === "full" ? 2 : 0);
    release();
    // A new viewer asks once, and an active reply ends the halt.
    const again = join(a);
    await flush();
    assert(requests.at(-1).keys.includes(a));
    requests.at(-1).resolve([game(a, 50, 9), game(b, 12, 9)]);
    await flush();
    hide(true);
    hide(false);
    await flush();
    assert.deepEqual(requests.at(-1).keys, [a, b]);
    again();
    other();
    query.clear();
  }
  assert.equal(fixtureStatus({ ...halted, score: null }), "Awaiting result");
  assert.equal(fixtureStatus({ ...halted, phase: "pregame", score: [0, 0] }), "Awaiting result");
  assert.equal(fixtureStatus({ ...halted, phase: "final" }), "Final");
  assert.equal(groupFor({ played: true }, halted, start), "Finished");
  // Once tip-off has passed without news, the Live groups and the cards no longer promise an upcoming game.
  const fixture = { scheduledAt: new Date(start).toISOString(), status: "scheduled" };
  const pregame = { ...halted, phase: "pregame", score: [0, 0] };
  for (const [view, at, group] of [[pregame, start, "Awaiting update"], [pregame, start - 1, "Upcoming"],
    [{ ...pregame, done: false }, start, "Awaiting update"], [{ ...pregame, done: false, delayed: false }, start, "Upcoming"]]) {
    assert.equal(groupFor(fixture, view, at), group);
  }
}
console.log("Halted scores keep their last clock without polling, reconnecting or counting as live.");
{
  const { join, requests, streams, client, query } = harness();
  const first = join(a, "saved"), second = join(b, "saved");
  await flush();
  assert.deepEqual(requests[0].keys, [a, b]);
  requests[0].resolve([{ ...game(a, 88), phase: "final", validAt: null, done: true }]);
  await flush();
  mock.timers.tick(60_000);
  await flush();
  assert.deepEqual(client.get(a).score, [88, 10]);
  assert(!client.get(b)?.score);
  assert.equal(client.confirmed().size, 0);
  assert.equal(streams.length, 0);
  assert.equal(requests.length, 1, "A missing saved result must not start polling");
  first();
  second();
  query.clear();
}
mock.timers.reset();
console.log("Repeated Headers keep the original window and published games leave the count.");

{
  const view = { ...game(a), data: { header: {}, points: [] }, sources: { boxscore: { status: "error" }, playbyplay: { status: "waiting" } } };
  assert.deepEqual(missingFeeds(view), { boxscore: "Waiting for box score.", playbyplay: "Loading play-by-play…", evolution: "Loading score evolution…" });
  assert.equal(missingFeeds({ ...view, done: true }).playbyplay, "Play-by-play unavailable.");
  const fixture = { status: "scheduled", scheduledAt: new Date(start - 60_000).toISOString() };
  assert.equal(groupFor(fixture, view, start), "Live");
  assert.equal(groupFor(fixture, { ...view, delayed: true }, start), "Awaiting update");
}
console.log("Interruptions keep the last view until expiry, then recover with corrections and per-source lag.");

assert.equal(fixtureStatus({ ...game(a), period: "OT1", clock: "02:01" }), "Live · OT1 · 02:01");
assert.equal(fixtureStatus({ ...game(a), scheduled: true }), null);
assert.equal(fixtureStatus({ ...game(a), validAt: null }), "Last score");
assert.equal(fixtureStatus({ ...game(a), score: null }), null);
assert.equal(fixtureStatus({ phase: "waiting", delayed: true }), null);
assert.equal(fixtureStatus({ ...game(a), delayed: true }), "Last score");
assert.equal(fixtureStatus({ ...game(a), done: true, phase: "final" }), "Final");
// The clock can still hold a period's last seconds in a break, or already the next period's full time.
for (const [elapsed, label, clock] of [["10:00", "End of Q1", "00:00"], ["20:00", "Halftime", "10:00"], ["30:00", "End of Q3", "00:22"],
  ["45:00", "End of OT1", "00:00"]]) {
  const pause = { ...game(a), period: "", clock, elapsed };
  assert.equal(fixtureStatus(pause), `Live · ${label}`);
  assert.equal(fixtureStatus({ ...pause, delayed: true }), `Last · ${label}`);
}
assert.equal(fixtureStatus({ ...game(a), period: "Q2", clock: "00:00", elapsed: "20:00" }), "Live · Q2 · 00:00");
// Header's game time counts completed minutes. The clock says which minute is being played.
for (const [period, clock, elapsed, minute] of [["Q1", "08:43", "01:00", 1], ["Q2", "", "10:00", undefined], ["", "10:00", "20:00", 19], ["OT1", "04:32", "40:00", 40]]) {
  assert.equal(headerMinute({ period, clock, elapsed }), minute);
}
assert.equal(headerMinute(undefined), undefined);

assert.equal(validView({ ...game(a), opensAt: Number.MAX_VALUE }, a), false);
assert.equal(confirmedInRound(new Set([a, b, "E2025:3", "E2026:4"]), "2026", [
  { gameCode: 1 }, { gameCode: "01" }, { gameCode: 2, played: true }, { gameCode: 3 },
]), 1);

// The first harnesses leave real expiry timers running for up to 150 seconds.
process.exit();
