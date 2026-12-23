import assert from "node:assert/strict";
import { QueryClient } from "@tanstack/react-query";
import { confirmedInRound, fixtureStatus } from "../src/live/fixtureStatus.js";
import { createLiveClient } from "../src/live/client.js";
import { gameKey, readScores, validView } from "../src/live/scores.js";

import { gameFlow, gameSpan } from "../src/live/lib/flow.js";
import { periodDividers, pbpRows } from "../src/live/lib/pbp.js";
import { quartersWon } from "../src/live/lib/comparison.js";
import { periodScore, runningScores } from "../src/live/lib/quarters.js";
import { hasFinalPlay, reconcileBox } from "../src/live/lib/scoring.js";
import { rotations } from "../src/live/lib/rotations.js";

{
  const first = { id: "1", period: "Q1", clock: "00:02", score: [2, 0], team: "A", player: "One", type: "2FGM", description: "" };
  const basket = { ...first, id: "2", period: "Q2", clock: "09:55", score: null };
  const free = { ...basket, id: "3", type: "FTM", clock: "09:40", score: [5, 0] };
  const plays = [first, basket, free];
  const gains = () => pbpRows(plays, []).map(row => row.gained);
  assert.deepEqual(periodDividers([first, basket])[1], { period: "Q2", points: null, end: null, ended: false });
  assert.equal(periodDividers(plays)[1].points, null);
  assert.deepEqual(periodDividers(plays)[1].end, [5, 0]);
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
  const full = reconcileBox(box, basket.score, "Q3");
  assert.deepEqual(full.map(t => t.quarters.Quarter3), [2, 0]);
  assert.deepEqual(runningScores(full, ["Quarter1", "Quarter2", "Quarter3"]), [[20, 20], [43, 42], [45, 42]]);
  delete full[0].quarters.Quarter2;
  assert.deepEqual(runningScores(full, ["Quarter1", "Quarter2", "Quarter3"]), [[20, 20], null, null]);
  console.log("Late joins preserve cumulative scores without inventing earlier play history.");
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
  assert.equal(client.get(a).notice, "Live updates delayed");
  browser.dispatchEvent(new Event("online"));
  await flush();
  requests.at(-1).resolve([game(a), game(b)]);
  await flush();
  assert.deepEqual(client.get(a).score, [16, 10]);
  assert(client.get(a).delayed);
  hide(true);
  hide(false);
  await flush();
  requests.at(-1).reject(Error("unavailable"));
  await flush();
  assert.deepEqual(client.get(a).score, [16, 10]);
  assert(client.get(a).delayed);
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
  assert(client.get(a).delayed);
  assert.deepEqual(client.get(a).score, [21, 10]);
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal(streams.length, 2);
  const renewed = streams[1];
  renewed.send(game(a, 22, 11));
  original.send(game(a, 90, 12), 7);
  assert.equal(client.get(a).notice, null);
  assert.deepEqual(client.get(a).score, [22, 10]);
  hide(true);
  assert(renewed.closed);
  assert(client.get(a).delayed);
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
  assert(client.get(b).delayed);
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
  assert.equal(client.get(a).notice, "Live updates delayed");
  hide(true);
  hide(false);
  await send(game(a, 43, 4));
  assert.deepEqual(client.get(a).score, [43, 10]);
  assert.equal(client.get(a).notice, null);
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
      assert.equal(view.notice, null);
    } else {
      assert.equal(view.data.header, undefined);
      assert.equal(view.notice, "Live updates delayed");
    }
    leave();
    assert.equal(client.get(a).data, undefined);
  }
  query.clear();
}
console.log("Reopening stored finals restores details without regressing confirmed scores.");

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
  assert(held.delayed);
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
  assert.equal(client.get(a).notice, null);
  leave();
  query.clear();
}
console.log("Independent Header and play freshness through standby and newer removals passed.");

import { gameDay, groupFor, inWindow } from "../src/live/gameDay.js";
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
  assert.equal(groupFor(slate[2], { phase: "in-progress" }, midnight), "Live");
  const later = [row(9, 1440), row(8, 1440), { ...row(10, 1450), phaseCode: "PO" }];
  assert.deepEqual(gameDay([slate[5], ...later], midnight).next.map(g => g.gameCode), [8, 9]);
  assert.deepEqual(gameDay([row(3, -1, "completed"), ...later], midnight).next, []);
  assert.deepEqual(gameDay([], midnight), { today: [], next: [] });
}
console.log("Local midnight, ordering, openings, exclusions and quiet-day fallback passed.");

{
  const { client, requests, streams, join, hide, query } = harness();
  const snapshots = [];
  const stop = client.observeConfirmed(() => snapshots.push([...client.confirmed()]));
  await flush();
  assert.equal(requests.length + streams.length, 0);
  const leave = join(a, "full");
  await flush();
  const source = streams[0];
  source.send(game(a));
  assert.deepEqual([...client.confirmed()], [a]);
  client.observeConfirmed(() => {})();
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

assert.equal(fixtureStatus({ ...game(a), period: "OT1", clock: "02:01" }), "Live · OT1 · 02:01");
assert.equal(fixtureStatus({ ...game(a), scheduled: true }), null);
assert.equal(fixtureStatus({ ...game(a), validAt: null }), "Awaiting update");
assert.equal(fixtureStatus({ ...game(a), delayed: true }), "Updates delayed");
assert.equal(fixtureStatus({ ...game(a), done: true, phase: "final" }), "Final");

assert.equal(validView({ ...game(a), opensAt: Number.MAX_VALUE }, a), false);
assert.equal(confirmedInRound(new Set([a, b, "E2025:3", "E2026:4"]), "2026", [
  { gameCode: 1 }, { gameCode: "01" }, { gameCode: 2, played: true }, { gameCode: 3 },
]), 1);
