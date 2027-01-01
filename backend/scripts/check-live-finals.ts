// Run from backend with: npx tsx scripts/check-live-finals.ts
// Add names to run only those, for example: npx tsx scripts/check-live-finals.ts budget outages
// Saving complete final stats, with simulated time, controlled feeds and request counts.
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { LiveHub } from "../src/live/hub";
import { missingDetails } from "../src/live/final";
import { endpoints, paths, type Endpoint } from "../src/live/model";
import { restore } from "../src/live/storage/postgres";
import { LiveSession } from "../src/live/storage/session";
import type { Fixture } from "../src/live/collector";
import { finalFeeds, header } from "./live-fixtures";
import { memoryPool } from "./live-memory";

const start = Date.parse("2026-12-23T19:00:00Z");
const minutes = (n: number) => start + Math.round(n * 60_000);
const key = "E2026:196";
type Feeds = Partial<Record<Endpoint, unknown>>;
const live = { header: { ...header, ScoreA: 22, ScoreB: 21, Quarter: "2", GameTime: "11:00" } };
const only = (score: Feeds["header"]): Feeds => ({ header: score });

function world(store = memoryPool()) {
  let now = start, hub: LiveHub, offset: number | null = null;
  const clock = () => offset === null ? now : Date.now() + offset;
  const w = {
    store, feeds: live as Feeds, fixtures: [{ key, startAt: start, eligible: true, finalAt: null }] as Fixture[],
    calls: {} as Record<string, number>, status: 200, catalogs: 0, catalogDown: false,
    byGame: new Map<string, Feeds>(),
    before: undefined as undefined | ((name: string, signal: AbortSignal, code: string) => unknown),
    get hub() { return hub; },
    total: () => Object.values(w.calls).reduce((sum, n) => sum + n, 0),
    details: () => w.total() - (w.calls.header ?? 0) - (w.calls.schedule ?? 0),
    at(minute: number) { now = minutes(minute); },
    // Only the timer calls pulse without a visitor.
    async wake(minute: number) { now = minutes(minute); await hub.pulse(); },
    async read(minute: number, level: "score" | "full" = "score") {
      now = minutes(minute);
      const [view] = await hub.read([key], level);
      // The score is served before the details arrive. Let the pass end before the simulated clock moves.
      await hub.pulse();
      return view;
    },
    saved: () => restore(store.pool, key, true, clock()),
    // Let real time run from here, so only the hub's own timer can act.
    run(minute: number) { offset = minutes(minute) - Date.now(); },
    boot() {
      const request: typeof fetch = async (input, init) => {
        const url = new URL(String(input));
        const name = endpoints.find(e => url.pathname === "/api/" + paths[e]) ?? "schedule";
        w.calls[name] = (w.calls[name] ?? 0) + 1;
        const code = url.searchParams.get("gamecode") ?? "";
        await w.before?.(name, init!.signal!, code);
        init?.signal?.throwIfAborted();
        if (name === "schedule") return Response.json({ data: [] });
        const body = (w.byGame.get(code) ?? w.feeds)[name];
        return body && w.status === 200 ? Response.json(body) : new Response(null, { status: w.status === 200 ? 503 : w.status });
      };
      hub = new LiveHub(async () => {
        w.catalogs++;
        if (w.catalogDown) throw Error("Database unavailable");
        return w.fixtures;
      }, season => new LiveSession(store.pool, season, request, clock), async (id, full, time) => {
        const saved = await restore(store.pool, id, full, time);
        return saved ? { state: saved.state, finalAt: saved.lifecycle.finalSince } : undefined;
      }, clock);
      return hub;
    },
  };
  w.boot();
  return w;
}
type World = ReturnType<typeof world>;

async function complete(w: World, home: number, away: number) {
  const saved = await w.saved();
  assert.equal(saved?.state.phase, "final");
  assert.deepEqual(Object.keys(saved!.state.data).sort(), [...endpoints].sort());
  assert.deepEqual(saved!.state.data.header?.score, [home, away]);
  assert.deepEqual(saved!.state.data.boxscore?.map(team => team.totals.points), [home, away]);
  assert.deepEqual(saved!.state.data.playbyplay?.plays.filter(p => p.score).at(-1)?.score, [home, away]);
  assert.equal(w.store.stats.leased, false, "No idle lease");
}

// Reads of a complete final cost no request, together, repeated, or after a restart.
async function quiet(w: World, minute: number) {
  const before = w.total();
  for (let i = 0; i < 2; i++) {
    const [cards, detail] = await Promise.all([w.read(minute + i), w.read(minute + i, "full"), w.read(minute + i, "full")]);
    assert.equal(cards.phase, "final");
    assert.equal(detail.data.boxscore?.[0].totals.points, detail.score?.[0]);
    assert(detail.data.playbyplay?.ended);
    await w.hub.close();
    w.boot();
  }
  await w.hub.start();
  await w.wake(minute + 2);
  assert.equal(w.total(), before, "A complete final must not reach EuroLeague again");
}

async function scoreCardFinal() {
  const w = world();
  await w.read(90);
  w.feeds = finalFeeds(91, 89);
  const card = await w.read(115);
  assert.equal(card.phase, "final");
  assert.equal(w.details(), 6);
  await w.wake(117); // The card's grace ends here, and with it the lease.
  await complete(w, 91, 89);
  await quiet(w, 140);
  await quiet(w, 1000);
  await w.hub.close();
}

// Game 191: the detail viewer left at 22-21 and only a score card saw the end.
async function staleBox() {
  const w = world();
  w.feeds = { ...finalFeeds(22, 21, 11), ...live, playbyplay: { ActualQuarter: 2, Live: true, SecondQuarter: [
    { NUMBEROFPLAY: 5, PLAYTYPE: "2FGM", POINTS_A: 22, POINTS_B: 21 }] } };
  await w.read(30, "full");
  await w.wake(32);
  assert.equal((await w.saved())?.state.data.boxscore?.[0].totals.points, 22);
  // At the end the box score feed is down. The old one stays until a retry replaces it.
  w.feeds = { ...finalFeeds(91, 89), boxscore: undefined };
  await w.read(115);
  assert.equal((await w.saved())?.state.data.boxscore?.[0].totals.points, 22);
  assert.equal((await w.saved())?.state.data.playbyplay?.ended, true);
  const before = w.details();
  w.feeds = finalFeeds(91, 89);
  await w.wake(116.5);
  assert.equal(w.details(), before, "Wait before retrying");
  await w.wake(117.1);
  assert.equal(w.details(), before + 1, "Retry only the missing feed");
  await complete(w, 91, 89);
  assert.equal((await w.read(140, "full")).data.boxscore?.[0].totals.points, 91);
  await quiet(w, 141);
  await w.hub.close();
}

// Games 196-198: an earlier version stored just the score. The first visitors share one recovery.
async function scoreOnlyRow() {
  const w = world();
  w.feeds = only(finalFeeds(80, 75).header);
  await w.read(115);
  delete w.store.game.correction_due.capture;
  await w.hub.close();
  for (const minute of [150, 1200]) {
    const store = memoryPool();
    store.table("games").set(JSON.stringify(["E2026", 196]), structuredClone(w.store.game));
    const late = world(store);
    late.feeds = finalFeeds(80, 75);
    late.at(minute);
    const views = await Promise.all([1, 2, 3].map(() => late.read(minute, "full")));
    for (const view of views) assert.equal(view.data.boxscore?.[1].totals.points, 75);
    assert.deepEqual([late.details(), late.calls.header ?? 0], [6, 0], "The saved final needs no Header");
    await complete(late, 80, 75);
    await quiet(late, minute + 5);
    await late.hub.close();
  }
}

async function unwatched() {
  const w = world();
  w.at(-600);
  await w.hub.start();
  await w.hub.pulse();
  await w.wake(119);
  assert.equal(w.total() + w.store.stats.queries, 0, "No work before the first check");
  await w.wake(120); // Still playing.
  assert.deepEqual(w.calls, { header: 1 });
  assert.equal(w.store.game, undefined);
  assert.equal(w.store.stats.leased, false);
  await w.wake(149);
  assert.equal(w.total(), 1);
  w.feeds = finalFeeds(102, 99, 45);
  await w.wake(150);
  assert.equal(w.total(), 8);
  await complete(w, 102, 99);
  const { queries } = w.store.stats;
  for (const minute of [152, 180, 300, 400]) await w.wake(minute);
  assert.equal(w.total(), 8);
  assert.equal(w.store.stats.queries, queries, "A completed game is never looked up again");
  assert.equal((await w.read(420, "full")).data.playbyplay?.plays.at(-1)?.period, "OT1");
  await quiet(w, 430);
  await w.hub.close();
}

// Nobody calls the hub after startup. Its own timer has to find the final, then stay asleep.
async function ownTimer() {
  const w = world();
  w.feeds = finalFeeds(91, 89);
  w.run(119.98);
  await w.hub.start();
  assert.equal(w.total(), 0);
  await wait(3000);
  assert.equal(w.total(), 7);
  await complete(w, 91, 89);
  const { queries } = w.store.stats;
  await wait(2500);
  assert.deepEqual([w.total(), w.store.stats.queries, w.catalogs], [7, queries, 1]);
  await w.hub.close();
}

async function restarts() {
  // Down through every check. The catch-up happens once at startup, up to a day after the tip.
  for (const [minute, expected] of [[600, 7], [1439, 7], [1441, 0]]) {
    const w = world();
    w.feeds = finalFeeds(70, 68);
    w.at(minute);
    await w.hub.start();
    await w.hub.pulse();
    assert.equal(w.total(), expected);
    if (expected) {
      await complete(w, 70, 68);
      await quiet(w, minute < 1000 ? minute + 1 : 1439.5);
    } else {
      assert.equal((await w.read(minute)).score, null);
      assert.equal(w.total(), 0);
    }
    await w.hub.close();
  }
}

async function budget() {
  // The result is known but its stats never arrive: five attempts per result, kept across restarts and visits.
  const w = world();
  w.feeds = only(finalFeeds(91, 89).header);
  await w.read(115);
  await w.wake(116.5);
  for (let minute = 117; minute < 1438; minute += 1) {
    await w.wake(minute);
    if (minute % 100 === 0) {
      await w.hub.close();
      w.boot();
      await w.hub.start();
      await w.read(minute, "full");
    }
    if (minute > 130) assert.equal(w.store.stats.leased && !w.hub.status.startsWith("active"), false);
  }
  assert.equal(w.details(), 5 * 6);
  assert.deepEqual((await w.read(1439, "full")).score, [91, 89]);
  assert.equal(w.store.stats.leased, false);
  await w.hub.close();

  // No final at all: the four checks, then one more for the first visitor.
  const lost = world();
  lost.feeds = {};
  lost.at(0);
  await lost.hub.start();
  for (let minute = 1; minute < 1438; minute++) await lost.wake(minute);
  assert.deepEqual(lost.calls, { header: 4 });
  for (let minute = 1000; minute < 1010; minute++) await Promise.all([lost.read(minute), lost.read(minute, "full")]);
  assert.deepEqual(lost.calls, { header: 5 });
  assert.equal(lost.store.stats.leased, false);
  await lost.hub.close();
}

async function blocked() {
  for (const status of [403, 429]) {
    const w = world();
    Object.assign(w, { status });
    w.at(130);
    await w.hub.start();
    for (const minute of [130, 150, 180, 300]) await w.wake(minute);
    await w.read(200, "full");
    assert.equal(w.total(), 1, "A restriction stops everything");
    assert.equal(w.store.stats.leased, false);
    await w.hub.close();
  }
}

async function excluded() {
  const w = world();
  w.feeds = finalFeeds(91, 89);
  w.at(0);
  await w.hub.start();
  w.fixtures = []; // Published, cancelled or postponed since.
  for (const minute of [120, 150, 180, 300]) await w.wake(minute);
  assert.equal(w.total() + w.store.stats.queries, 0);
  assert.equal(w.catalogs, 2);
  await assert.rejects(w.read(310), { status: 404 });
  await w.hub.close();

  // A moved game is planned from its new tip, and one weeks away is not served yet.
  const moved = world();
  moved.feeds = finalFeeds(91, 89);
  moved.at(0);
  await moved.hub.start();
  moved.fixtures = [{ ...moved.fixtures[0], startAt: minutes(60) }, { ...moved.fixtures[0], key: "E2026:300", startAt: minutes(20_000) }];
  await moved.wake(120);
  assert.equal(moved.total(), 0);
  await assert.rejects(moved.hub.read(["E2026:300"], "score"), { status: 404 });
  await moved.wake(180);
  assert.equal(moved.total(), 7);
  await moved.wake(20_000 + 119);
  assert.equal(moved.total(), 7);
  await moved.wake(20_000 + 120);
  assert.equal(moved.total(), 14);
  await moved.hub.close();
}

async function corrections() {
  // The feeds already carry the corrected result, so the saved Header is the stale one.
  const w = world();
  w.feeds = { ...finalFeeds(91, 90), header: finalFeeds(91, 89).header };
  w.at(150);
  await w.hub.start();
  await w.hub.pulse();
  assert.equal(w.calls.header, 1);
  w.feeds = finalFeeds(91, 90);
  await w.wake(152);
  assert.equal(w.calls.header, 2);
  await complete(w, 91, 90);
  await w.hub.close();

  // A tie withdraws the final. The overtime result is found by a later check.
  const tied = world();
  tied.feeds = finalFeeds(85, 82);
  await tied.read(115);
  tied.feeds = only({ ...header, Quarter: "", GameTime: "40:00", ScoreA: 85, ScoreB: 85 });
  await tied.read(115.9);
  await tied.read(116.8);
  await tied.read(117.1);
  assert.equal((await tied.saved())?.state.phase, "in-progress");
  await tied.wake(119);
  tied.feeds = finalFeeds(97, 93, 45);
  await tied.wake(120);
  await complete(tied, 97, 93);
  await tied.hub.close();
}

async function outages() {
  // A database that is down at startup or while saving. Bounded tries, then the same result.
  const w = world();
  w.feeds = finalFeeds(91, 89);
  w.catalogDown = true;
  w.at(119);
  await w.hub.start(1);
  assert.equal(w.catalogs, 1);
  w.catalogDown = false;
  w.store.stats.failWrites = true;
  w.at(130);
  await w.hub.start();
  for (let minute = 130; minute < 1400; minute++) await w.wake(minute);
  assert(w.total() <= 7 * 8, `${w.total()} requests with failed writes`);
  assert.equal(w.store.stats.leased, false);
  w.store.stats.failWrites = false;
  await w.hub.close();
  w.boot();
  await w.read(1401, "full");
  await complete(w, 91, 89);
  await w.hub.close();

  // Another server owns the lease during a deploy. Try again shortly, without a request.
  const second = world();
  second.feeds = finalFeeds(91, 89);
  second.store.stats.leased = true;
  second.at(600);
  await second.hub.start();
  await second.hub.pulse();
  assert.equal(second.total(), 0);
  second.store.stats.leased = false;
  await second.wake(602);
  await complete(second, 91, 89);
  await second.hub.close();
}

// F-43. A correction that cannot be saved must not renew its retry budget from the old stored record.
async function unsavedCorrection() {
  const w = world();
  w.feeds = finalFeeds(91, 89);
  await w.read(115);
  w.store.stats.failWrites = true;
  w.feeds = finalFeeds(91, 90);
  const before = w.details();
  for (let second = 5; second <= 600; second += 5) await w.read(115 + second / 60);
  assert(w.details() - before <= 3 * 6, `${w.details() - before} detail requests with failed writes`);
  w.store.stats.failWrites = false;
  for (let minute = 126; minute < 300; minute++) await w.wake(minute);
  await complete(w, 91, 90);
  await w.hub.close();
}

// F-44. Two feeds are down at the final and only the box score comes back.
async function partlyRecovered() {
  const w = world();
  w.feeds = { ...finalFeeds(22, 21, 11), ...live, playbyplay: { ActualQuarter: 2, Live: true, SecondQuarter: [
    { NUMBEROFPLAY: 5, PLAYTYPE: "2FGM", POINTS_A: 22, POINTS_B: 21 }] } };
  await w.read(30, "full");
  await w.wake(32);
  w.feeds = { ...finalFeeds(91, 89), boxscore: undefined, comparison: undefined };
  // The card checks the final again, so its view is newer than the stored Header change.
  for (const minute of [115, 116, 117.05]) await w.read(minute);
  await w.wake(118.2);
  w.feeds = { ...finalFeeds(91, 89), comparison: undefined };
  for (const minute of [128, 140, 160, 260]) await w.wake(minute);
  const view = await w.read(400, "full");
  assert.deepEqual(view.data.boxscore?.map(team => team.totals.points), [91, 89]);
  await w.hub.close();
}

// F-45. Shots and the score progression stop one basket short of the result.
async function shortFeeds() {
  for (const name of ["points", "evolution"] as const) {
    const w = world();
    w.feeds = { ...finalFeeds(91, 89), [name]: finalFeeds(89, 89)[name] };
    await w.read(115);
    const before = w.details();
    w.feeds = finalFeeds(91, 89);
    await w.wake(117.1);
    assert.equal(w.details(), before + 1, `Retry only ${name}`);
    const { points, evolution } = (await w.saved())!.state.data;
    assert.equal(points!.reduce((sum, shot) => sum + shot.points, 0), 180);
    assert.deepEqual([evolution!.home.at(-1), evolution!.away.at(-1)], [91, 89]);
    await w.wake(119);
    await quiet(w, 140);
    await w.hub.close();
  }
}

// F-46. The database is down when the last retry comes, after the regular checks.
async function lateOutage() {
  const w = world();
  w.feeds = { ...finalFeeds(91, 89), boxscore: undefined };
  w.at(299);
  await w.hub.start();
  await w.hub.pulse();
  w.store.stats.down = true;
  for (let minute = 301; minute < 330; minute++) await w.wake(minute);
  w.store.stats.down = false;
  w.feeds = finalFeeds(91, 89);
  await w.wake(400);
  assert.equal((await w.saved())?.state.data.boxscore, undefined);
  assert.equal((await w.read(600, "full")).data.boxscore?.[0].totals.points, 91);
  await complete(w, 91, 89);
  await quiet(w, 605);
  await w.hub.close();
}

// F-47. The feeds hang. A visitor still gets the stored score well before the page gives up at 15 seconds.
async function slowFeeds() {
  const w = world();
  w.feeds = only(finalFeeds(91, 89).header);
  await w.read(115);
  await w.hub.close();
  delete w.store.game.correction_due.capture;
  w.boot();
  w.feeds = finalFeeds(91, 89);
  let arrive = () => {};
  const arrived = new Promise<void>(resolve => { arrive = resolve; });
  w.before = () => arrived;
  const from = performance.now();
  w.at(1000);
  const views = (await Promise.all([w.hub.read([key], "full"), w.hub.read([key], "score")])).flat();
  assert(performance.now() - from < 6000);
  for (const view of views) assert.deepEqual([view.score, view.phase, view.done], [[91, 89], "final", true]);
  // The attempt goes on without the visitor.
  arrive();
  await w.hub.pulse();
  await complete(w, 91, 89);
  await quiet(w, 1005);
  await w.hub.close();
}

// F-47, inside the first six hours. A recovery whose feeds hang holds up neither its own visitor nor a live game.
async function slowRecovery() {
  for (const [minute, headers] of [[120, true], [200, true], [120, false]] as const) {
    const w = world();
    w.feeds = only(finalFeeds(91, 89).header);
    await w.read(115);
    await w.hub.close();
    delete w.store.game.correction_due.capture;
    const other = { ...w.fixtures[0], key: "E2026:200", startAt: minutes(100) };
    w.fixtures.push(other);
    w.byGame.set("200", live);
    w.boot();
    w.feeds = finalFeeds(91, 89);
    // Real fetch rejects when its request is cancelled. The interval stands in for its open socket.
    const socket = setInterval(() => {}, 1000);
    w.before = (name, signal) => name === "schedule" || (name === "header" && headers) ? undefined
      : new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    w.at(minute);
    const from = performance.now();
    const took = () => performance.now() - from;
    const [detail, card] = await Promise.all([
      w.hub.read([key], "full").then(([view]) => ({ view, ms: took() })),
      headers ? w.hub.read([other.key], "score").then(([view]) => ({ view, ms: took() })) : null,
    ]);
    assert.deepEqual([detail.view.score, detail.view.phase], [[91, 89], "final"]);
    assert(detail.ms < 6000, `Stored final after ${detail.ms} ms`);
    if (card) {
      assert.deepEqual(card.view.score, [22, 21]);
      assert(card.ms < 1000, `Live score at minute ${minute} after ${card.ms} ms`);
      await w.hub.pulse();
      assert(took() < 12_000, `The pass took ${took()} ms`);
    }
    await w.hub.close();
    clearInterval(socket);
  }
}

// F-50. The save of a corrected score fails and its only viewer leaves.
async function lostCorrection() {
  for (const down of ["failWrites", "down"] as const) {
    const w = world();
    w.feeds = finalFeeds(91, 89);
    await w.read(115);
    w.store.stats.failWrites = true;
    w.feeds = finalFeeds(91, 90);
    await w.read(117.1);
    w.store.stats[down] = true;
    for (let minute = 117.3; minute < 121; minute += 0.2) await w.wake(minute);
    Object.assign(w.store.stats, { failWrites: false, down: false });
    for (let minute = 121; minute < 310; minute++) await w.wake(minute);
    await complete(w, 91, 90);
    await quiet(w, 400);
    await w.hub.close();
  }
}

// F-51, F-43. Details fetched during a write outage are kept, not fetched and dropped until the budget is gone.
async function longOutage() {
  const w = world();
  w.feeds = finalFeeds(91, 89);
  await w.read(115);
  w.store.stats.failWrites = true;
  w.feeds = finalFeeds(91, 90);
  const before = w.details();
  for (let second = 5; second <= 600; second += 5) await w.read(115 + second / 60);
  for (let minute = 126; minute < 305; minute++) await w.wake(minute);
  assert.equal(w.details() - before, 6, "Read once for the corrected score");
  w.store.stats.failWrites = false;
  const view = await w.read(600, "full");
  assert.deepEqual([view.score, view.data.boxscore?.map(team => team.totals.points)], [[91, 90], [91, 90]]);
  await complete(w, 91, 90);
  await w.hub.close();
}

// F-58. Two stalled feeds must not take both workers on every attempt at the same final.
async function slowPair() {
  const w = world();
  w.feeds = finalFeeds(91, 89);
  w.before = (name, signal) => {
    if (name === "boxscore" || name === "playbyplay") {
      return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    }
  };
  const socket = setInterval(() => {}, 1000);
  try {
    w.at(120);
    await w.hub.start();
    await w.wake(120);
    assert.equal(w.details(), 2);
    await w.hub.close();
    w.boot();
    w.at(122);
    await w.hub.start();
    await w.wake(122);
    const saved = (await w.saved())!.state;
    assert.equal(saved.capture?.attempts, 2);
    assert.deepEqual(missingDetails(saved), ["boxscore", "playbyplay"]);
    assert.equal(w.details(), 8, "Four healthy feeds once and two stalled feeds twice");
    await w.hub.close();
    w.boot();
    w.before = undefined;
    await w.read(133, "full");
    await complete(w, 91, 89);
    assert.equal(w.details(), 10, "Only the two missing feeds need another request after restart");
  } finally {
    clearInterval(socket);
    await w.hub.close();
  }
}

// F-53. The first two games occupy all four workers until the shared deadline.
async function slowBatch() {
  const w = world();
  const last = "E2026:198";
  w.fixtures = [key, "E2026:197", last].map(id => ({ ...w.fixtures[0], key: id }));
  w.feeds = finalFeeds(91, 89);
  let calls = 0;
  w.before = (name, signal, code) => {
    if (name === "header") return;
    if (code === "198") { calls++; return; }
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  };
  const socket = setInterval(() => {}, 1000);
  try {
    w.at(120);
    await w.hub.start();
    await w.wake(120);
    const saved = () => restore(w.store.pool, last, true, minutes(121));
    assert.equal(calls, 0);
    assert.equal((await saved())?.state.capture?.attempts, 0, "An unstarted game keeps all its attempts");
    await w.wake(121);
    assert.equal(calls, 6);
    assert.deepEqual(missingDetails((await saved())!.state), []);
    assert.equal(w.store.stats.leased, false);
    await w.hub.close();
    w.fixtures = w.fixtures.slice(-1);
    w.boot();
    w.at(600);
    const before = w.total();
    const [view] = await w.hub.read([last], "full");
    assert.deepEqual(view.data.boxscore?.map(team => team.totals.points), [91, 89]);
    assert.equal(w.total(), before);
  } finally {
    clearInterval(socket);
    await w.hub.close();
  }
}

// F-54. After the last scheduled check, a skipped Header still needs a turn.
async function skippedHeader() {
  const w = world();
  w.fixtures = [196, 197, 198, 199, 200].map(code => ({ ...w.fixtures[0], key: "E2026:" + code }));
  w.feeds = finalFeeds(91, 89);
  const headers: string[] = [];
  w.before = (name, signal, code) => {
    if (name !== "header") return;
    headers.push(code);
    if (code !== "200") return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  };
  const socket = setInterval(() => {}, 1000);
  try {
    w.at(600);
    await w.hub.start();
    await w.wake(600);
    assert.deepEqual(headers, ["196", "197", "198", "199"]);
    assert.equal(w.store.stats.leased, false);
    await w.wake(602);
    assert.deepEqual(headers, ["196", "197", "198", "199", "200"]);
    const saved = await restore(w.store.pool, "E2026:200", true, minutes(602));
    assert.deepEqual(saved?.state.data.boxscore?.map(team => team.totals.points), [91, 89]);
    assert.deepEqual(missingDetails(saved!.state), []);
    await w.wake(610);
    await w.wake(1000);
    assert.equal(w.total(), 11);
    assert.equal(w.store.stats.leased, false);
  } finally {
    clearInterval(socket);
    await w.hub.close();
  }
}

// F-55. Late details cannot roll back a final, but valid corrections still apply.
async function laggingCorrection() {
  const w = world();
  const final = finalFeeds(91, 89);
  w.feeds = final;
  await w.read(115);
  w.feeds = { ...finalFeeds(22, 21), header: final.header };
  const view = await w.read(117, "full");
  assert.deepEqual(view.data.boxscore?.map(team => team.totals.points), [91, 89]);
  assert.deepEqual(missingDetails((await w.saved())!.state), []);
  const corrected = finalFeeds(91, 89);
  corrected.boxscore.Stats[0].PlayersStats[0].Minutes = "39:30";
  w.feeds = corrected;
  await w.read(119, "full");
  assert.equal((await w.saved())?.state.data.boxscore?.[0].players[0].minutes, "39:30");
  w.feeds = { ...finalFeeds(22, 21), header: final.header };
  await w.read(121, "full");
  await w.wake(125);
  await w.hub.close();
  w.boot();
  await complete(w, 91, 89);
  await quiet(w, 700);
  await w.hub.close();
}

// F-56. The combined score cannot tell which team made the baskets.
async function swappedShots() {
  const w = world();
  const final = finalFeeds(91, 89);
  const identified = { ...final, header: { ...final.header, CodeTeamA: "A", CodeTeamB: "B" } };
  w.feeds = { ...identified, points: finalFeeds(89, 91).points };
  w.at(120);
  await w.hub.start();
  await w.wake(120);
  assert.deepEqual(missingDetails((await w.saved())!.state), ["points"]);
  w.feeds = identified;
  await w.wake(122);
  assert.equal(w.calls.points, 2);
  assert.deepEqual((await w.saved())!.state.data.points?.map(shot => [shot.team, shot.points]), [["A", 91], ["B", 89]]);
  await w.hub.close();
  w.boot();
  await quiet(w, 600);
  await w.hub.close();
}

// F-51. A feed can lag even though storage already lists it for this exact result.
async function lastWrite() {
  for (const name of ["boxscore", "points", "playbyplay", "evolution"] as const) {
    const w = world();
    w.feeds = { ...finalFeeds(91, 89), [name]: finalFeeds(89, 89)[name] };
    w.at(120);
    await w.hub.start();
    for (const minute of [120, 122, 132, 162]) await w.wake(minute);
    assert.deepEqual(missingDetails((await w.saved())!.state), [name]);
    w.feeds = finalFeeds(91, 89);
    w.store.stats.failWrites = true;
    await w.wake(252);
    w.store.stats.failWrites = false;
    await w.wake(254);
    await w.hub.close();
    const saved = (await w.saved())!.state;
    assert.equal(w.calls[name], 5);
    assert.equal(saved.capture?.attempts, 5);
    assert.deepEqual(saved.data.boxscore?.map(team => team.totals.points), [91, 89]);
    assert.deepEqual(saved.data.playbyplay?.plays.filter(play => play.score).at(-1)?.score, [91, 89]);
    assert.deepEqual(saved.data.points?.map(shot => shot.points), [91, 89]);
    assert.deepEqual([saved.data.evolution?.home.at(-1), saved.data.evolution?.away.at(-1)], [91, 89]);
    assert.deepEqual(missingDetails(saved), [], name);
    w.boot();
    await quiet(w, 600);
    await w.hub.close();
  }
}

// F-52. A visit during the outage must not be the last one that counts.
async function visitDuringOutage() {
  const w = world();
  w.feeds = { ...finalFeeds(91, 89), boxscore: undefined };
  w.at(299);
  await w.hub.start();
  await w.hub.pulse();
  w.store.stats.failWrites = true;
  for (let minute = 301; minute < 400; minute++) await w.wake(minute);
  const before = w.total();
  for (let minute = 380; minute < 390; minute++) await w.read(minute, "full");
  assert(w.total() - before <= 2, "Repeated visits share one attempt");
  w.store.stats.failWrites = false;
  w.feeds = finalFeeds(91, 89);
  await w.read(600, "full");
  await complete(w, 91, 89);
  await w.hub.close();
}

// Outages, missing feeds, corrections, visits and restarts in random order. Then everything works again.
async function randomEvents() {
  for (let seed = 1; seed <= 400; seed++) {
    let state = seed;
    const random = () => { state = Math.imul(state ^ (state >>> 15), 2246822519) + 0x6d2b79f5 | 0; return ((state ^ (state >>> 13)) >>> 0) / 2 ** 32; };
    const log: string[] = [];
    const w = world();
    w.at(0);
    await w.hub.start();
    let score = [91, 89], minute = 60;
    const down = new Set<Endpoint>();
    const feeds = () => {
      const all: Feeds = minute < 110 ? { ...finalFeeds(22, 21, 11), ...live } : finalFeeds(score[0], score[1]);
      w.feeds = Object.fromEntries(Object.entries(all).filter(([name]) => !down.has(name as Endpoint)));
    };
    // A lease nobody could delete expires after 30 seconds, long before an outage ends here.
    const recover = () => { if (w.store.stats.down) Object.assign(w.store.stats, { down: false, leased: false }); };
    const step = async (from: number) => {
      minute = from + 0.2 + random() ** 3 * (from < 130 ? 5 : 40);
      const roll = random();
      if (roll < 0.12) w.store.stats.failWrites = !w.store.stats.failWrites;
      else if (roll < 0.2) {
        if (w.store.stats.down) recover();
        else w.store.stats.down = true;
      } else if (roll < 0.4) {
        // Without a Header there is no result to complete. The budget check covers that.
        const name = endpoints[1 + Math.floor(random() * (endpoints.length - 1))];
        if (!down.delete(name)) down.add(name);
      } else if (roll < 0.45 && minute > 110) score = [91, 85 + Math.floor(random() * 5)];
      else if (roll > 0.95) {
        await w.hub.close();
        w.boot();
        w.at(minute);
        await w.hub.start(1);
        log.push("restart");
      }
      feeds();
      const level = random() < 0.5 ? "full" : "score";
      log.push(`${minute.toFixed(1)} ${roll.toFixed(2)} ${level}`);
      if (random() < 0.4) await w.read(minute, level).catch(() => {});
      else await w.wake(minute);
    };
    const why = () => `seed ${seed}: ${score} ${log.join(", ")}`;
    while (minute < 420) await step(minute);
    recover();
    w.store.stats.failWrites = false;
    down.clear();
    for (const next of [480, 500, 600, 700, 800]) { minute = next; feeds(); await w.wake(minute); await w.read(minute, "full"); }
    const view = await w.read(820, "full");
    const saved = await w.saved();
    assert.equal(w.store.stats.leased, false, why());
    const box = saved?.state.data.boxscore?.map(team => team.totals.points);
    if (saved) {
      assert.deepEqual(view.score, saved.state.data.header?.score, `Served score, ${why()}`);
      assert.deepEqual(view.data.boxscore?.map(t => t.totals.points), box, `Served box, ${why()}`);
    }
    const capture = saved?.state.capture;
    // Either complete and consistent, or its five attempts are honestly spent.
    if (!capture || capture.attempts <= 4) {
      assert.equal(saved?.state.phase, "final", why());
      assert.deepEqual(box, saved!.state.data.header!.score, why());
    }
    const before = w.total();
    for (const m of [830, 1000, 1200]) { await w.wake(m); await w.read(m, "full"); }
    assert.equal(w.total(), before, `Quiet afterwards, ${why()}`);
    await w.hub.close();
  }
}

async function shutdown() {
  const w = world();
  w.feeds = finalFeeds(91, 89);
  let reached = () => {};
  const waiting = new Promise<void>(resolve => { reached = resolve; });
  // The detail feeds hang until the request is cancelled.
  w.before = (name, signal) => {
    if (name === "header" || name === "schedule") return;
    reached();
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  };
  w.at(115);
  const reading = w.hub.read([key], "score").catch(() => {});
  await waiting;
  await w.hub.close();
  await reading;
  assert.equal(w.store.stats.leased, false);
  assert(w.details() <= 2, "No further feed starts during a shutdown");
  assert.deepEqual((await w.saved())?.state.data.header?.score, [91, 89]);
  w.before = undefined;
  const total = w.total();
  await w.hub.pulse();
  assert.equal(w.total(), total);
  // The next process finishes the job from the saved score.
  w.boot();
  w.at(116);
  await w.hub.start();
  await w.wake(120);
  await complete(w, 91, 89);
  await w.hub.close();
}

async function main() {
  // A check that hangs lets Node exit early. That is a failure too.
  process.exitCode = 1;
  for (const check of [scoreCardFinal, staleBox, scoreOnlyRow, unwatched, ownTimer, restarts, budget, blocked, excluded, corrections, outages,
    unsavedCorrection, partlyRecovered, shortFeeds, lateOutage, slowFeeds,
    slowRecovery, slowPair, slowBatch, skippedHeader, laggingCorrection, swappedShots, lostCorrection, longOutage, lastWrite,
    visitDuringOutage, randomEvents, shutdown]) {
    if (process.argv.length > 2 && !process.argv.includes(check.name)) continue;
    await check();
    console.log(check.name, "passed.");
  }
  process.exitCode = 0;
}
void main();
