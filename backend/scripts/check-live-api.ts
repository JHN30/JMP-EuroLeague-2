import assert from "node:assert/strict";
// Load the router and hub from the same build so they share the SelectionError class.
const built = process.argv.includes("--built");
const { LiveHub, summary }: typeof import("../src/live/hub") =
  built ? require("../dist/live/hub") : require("../src/live/hub");
import { newGame, observe } from "../src/live/state";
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
  const session: Pick<LiveSession, "status" | "games" | "tick" | "close" | "effective"> = {
    effective: f => f,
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
    const first = await connect("9999");
    const initial = await first.receive("snapshot");
    assert.equal(initial.from, 0);
    const state = session.games.get(key)!.state;
    time(15_000);
    observe(state, { at: start + 15_000, endpoint: "header", httpStatus: 200, data: { ...header, ScoreA: 17 } });
    await hub.pulse();
    const update = await first.receive("update");
    assert.equal(update.from, initial.game.revision);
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
    } finally { await hub.close(); }
  }
  console.log("Late final correction window on stream, reconnect and restart passed.");
}
void lifecycle().then(http).then(lateFinal);
