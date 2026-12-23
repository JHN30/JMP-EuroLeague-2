// Run from backend with: node --import tsx scripts/check-live-foundations.ts
import assert from "node:assert/strict";
import { liveCoverage, type LiveFixture, type ViewerDemand } from "../src/live/coverage";
import { liveGameKey, liveSources } from "../src/live/game";
import { recordedObservations, type Recording } from "../src/live/recording";

const game = "E2026:131";
assert.equal(liveGameKey("2026", "131"), game);
assert.equal(liveGameKey("E2026", 131), game);
assert.equal(liveGameKey("E2026", "0131"), game);
assert.equal(liveGameKey("2026", "0001"), "E2026:1");
assert.equal(liveGameKey("2026", 9999), "E2026:9999");
assert.notEqual(liveGameKey("2025", 131), game);
for (const invalid of [undefined, null, [], 2026, "U2026", "e2026", "202", "20260", " 2026"]) {
  assert.equal(liveGameKey(invalid, 131), null);
}
for (const invalid of [undefined, null, [1], true, 0, -1, 1.5, NaN, Infinity, 10000, "", "0000", "00001", " 1", "1e2", "1.0"]) {
  assert.equal(liveGameKey("2026", invalid), null);
}
assert.deepEqual(liveSources, ["header", "boxscore", "playbyplay", "points", "evolution", "comparison", "shootinggraphic"]);
console.log("Live game identities and sources passed.");

const minute = 60_000;
const startAt = Date.parse("2026-12-22T23:30:00Z");
const opensAt = startAt - 5 * minute;
const fixture: LiveFixture = { key: game, eligible: true, startAt, finalAt: null };
const card: ViewerDemand = { key: game, level: "score", endedAt: null };
const detail: ViewerDemand = { key: game, level: "full", endedAt: null };
const off = { level: "off", sources: [] } as const;
const score = { level: "score", sources: ["header"] } as const;
const full = { level: "full", sources: liveSources } as const;

function check(
  now: number,
  viewers: ViewerDemand[],
  expected: ReturnType<typeof liveCoverage>,
  overrides: Partial<LiveFixture> = {},
) {
  assert.deepEqual(liveCoverage({ ...fixture, ...overrides }, viewers, now), expected);
}

check(opensAt - 1, [detail], off);
check(opensAt, [], off);
check(opensAt, [{ ...detail, endedAt: opensAt - 1 }], off);
check(opensAt, [card], score);
check(startAt, [card, detail], full);
check(startAt, [detail, card], full);
check(startAt, [detail], off, { eligible: false }); // Cancelled or postponed.
check(startAt, [detail], off, { key: null });
check(startAt, [detail], off, { startAt: null });
check(startAt, [detail], off, { startAt: NaN });
check(NaN, [detail], off);
check(startAt, [detail], off, { finalAt: Infinity });
check(startAt, [{ ...detail, endedAt: NaN }], off);
check(startAt, [{ ...detail, endedAt: startAt + 1 }], off);

const otherGame = liveGameKey("2026", 132);
assert.ok(otherGame);
const both = [detail, { ...card, key: otherGame }];
check(startAt, both, full);
check(startAt, both, score, { key: otherGame });
check(startAt, [detail], off, { key: otherGame });

const departed = { ...detail, endedAt: startAt };
check(startAt, [departed, card], full);
check(startAt + minute - 1, [departed, card], full);
check(startAt + minute, [departed, card], score);
check(startAt + minute, [departed, card], score);
check(startAt + minute, [departed, detail], full);
const leftCard = { ...card, endedAt: startAt + minute };
check(startAt + 2 * minute - 1, [departed, leftCard], score);
check(startAt + 2 * minute, [departed, leftCard], off);

const finalAt = startAt + 120 * minute; // Next UTC day.
const stop = finalAt + 10 * minute;
check(finalAt - 1, [detail], full);
check(finalAt, [], off, { finalAt });
check(stop - 1, [card], score, { finalAt });
check(stop, [detail], off, { finalAt });
check(stop, [{ ...detail, endedAt: stop - 1 }], off, { finalAt });
const expiry = startAt + 6 * 60 * minute;
check(expiry - 1, [detail], full);
check(expiry, [detail], off);
check(expiry, [{ ...card, endedAt: expiry - 1 }], off);
check(expiry, [detail], full, { finalAt: expiry - minute });
console.log("Viewer demand, grace and game windows passed.");

// Synthetic observations in the demo's recording format. No file, server or clock required.
const join = startAt + 35 * minute;
const recording: Recording = {
  season: "E2026",
  game: "131",
  events: [
    { at: startAt, endpoint: "header", httpStatus: 200, data: { ScoreA: "0", ScoreB: "0" } },
    { at: join - 20, endpoint: "boxscore", httpStatus: 200, data: { Teams: [{ Points: 32 }] } },
    { at: join - 10, endpoint: "header", httpStatus: 200, data: { ScoreA: "32", ScoreB: "31" } },
    { at: join - 5, endpoint: "header", httpStatus: 503, data: { message: "Unavailable" } },
    { at: join - 2, endpoint: "boxscore", httpStatus: 200, error: "Empty response body" },
    { at: join, endpoint: "points", httpStatus: 200 },
    { at: join + 1, endpoint: "playbyplay", httpStatus: 200, data: { ActualQuarter: 2 } },
    { at: finalAt, endpoint: "header", httpStatus: 200, data: { ScoreA: "81", ScoreB: "78" } },
    { at: finalAt + 2 * minute, endpoint: "header", httpStatus: 200, data: { ScoreA: "80", ScoreB: "78" } },
  ],
};

function replay(at: number, viewers: ViewerDemand[]) {
  const { sources } = liveCoverage({ ...fixture, finalAt: at >= finalAt ? finalAt : null }, viewers, at);
  return recordedObservations(recording, game, sources, at);
}

assert.equal(replay(join, []).size, 0);
assert.equal(replay(opensAt, [detail]).size, 0);
assert.deepEqual([...replay(join, [card]).keys()], ["header"]);
const late = replay(join, [detail]);
assert.equal(late.size, 2);
assert.deepEqual(late.get("header"), recording.events[2]);
assert.deepEqual(late.get("boxscore"), recording.events[1]);
assert.equal(late.has("points"), false);
assert.equal(late.has("playbyplay"), false);
assert.equal(replay(join + 1, [detail]).has("playbyplay"), true);
assert.equal(recordedObservations(recording, otherGame, liveSources, join).size, 0);
assert.equal(recordedObservations(recording, "E2025:131", liveSources, join).size, 0);
assert.equal(recordedObservations(recording, game, liveSources, NaN).size, 0);
assert.deepEqual(replay(finalAt, [card]).get("header")?.data, { ScoreA: "81", ScoreB: "78" });
assert.deepEqual(replay(finalAt + 2 * minute, [card]).get("header")?.data, { ScoreA: "80", ScoreB: "78" });
assert.equal(replay(stop, [detail]).size, 0);
console.log("Offline late joins, missing data, failures and corrections passed.");
